"""Persisted ingestion workflow with bounded file storage and background analysis."""

import json
from datetime import datetime, timedelta, timezone
from math import isfinite
from pathlib import Path
from uuid import uuid4
from xml.etree.ElementTree import ParseError

import cv2
import numpy as np
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from fastapi.responses import FileResponse
from pydantic import AwareDatetime, TypeAdapter, ValidationError
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from .assessments import match, recalculate
from .database import DEMO, ROOT, SessionLocal, get_db, guard_transaction
from .diagnostics import health
from .entities import SIM
from .evidence import FrameEvidence, GPSPoint
from .field import EvidenceAsset, ProcessingJob, Vehicle
from .gps import Position, Track, parse, utc_naive
from .ingestion import (
    ALLOWED_VIDEO_EXTENSIONS,
    MAX_UPLOAD_BYTES,
    VIDEO_DIR,
    evidence_path,
    require_original_access,
)
from .models import Audit, RoadEvent, Segment
from .storage import evidence_storage
from .video_pipeline import analyse

router = APIRouter()
UTC = timezone.utc
SOURCE = "VIDEO_INFERENCE"
DERIVED = VIDEO_DIR / "derived"


def save(file, path, limit):
    with path.open("xb") as output:
        size = 0
        while chunk := file.file.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                raise HTTPException(413, "Attachment exceeds the upload limit.")
            output.write(chunk)
    if not size:
        raise HTTPException(422, "Attachment is empty.")
    return size


@router.post("/audits/submit", status_code=202)
def submit(
    tasks: BackgroundTasks,
    file: UploadFile = File(...),
    gps: UploadFile | None = File(None),
    name: str = Form(min_length=2, max_length=120),
    vehicle_id: int = Form(),
    captured_at: str = Form(),
    sample_fps: int = Form(5, ge=5, le=10),
    retention_days: int = Form(30, ge=1, le=365),
    redact: bool = Form(True),
    cutoff: int = Form(55, ge=10, le=90),
    corridor: str = Form(),
    db: Session = Depends(get_db),
):
    evidence_storage.require()
    if DEMO:
        raise HTTPException(403, "Use the private workspace for original footage.")
    if len(name.strip()) < 2:
        raise HTTPException(422, "Enter an audit name.")
    vehicle = db.get(Vehicle, vehicle_id)
    if not vehicle or vehicle.corridor != corridor or vehicle.status != "Active":
        raise HTTPException(422, "Select an active vehicle assigned to this corridor.")
    try:
        instant = utc_naive(TypeAdapter(AwareDatetime).validate_python(captured_at))
    except ValidationError as exc:
        raise HTTPException(
            422, "Capture start must be an ISO timestamp with a UTC offset."
        ) from exc
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(415, "Choose an MP4, MOV, AVI, MKV or WebM clip.")
    key = uuid4().hex
    target = VIDEO_DIR / (key + suffix)
    track_file = (
        VIDEO_DIR / (key + Path(gps.filename or "").suffix.lower()) if gps else None
    )
    if track_file and track_file.suffix not in {".csv", ".gpx"}:
        raise HTTPException(415, "GPS attachments must be CSV or GPX.")
    try:
        size = save(file, target, MAX_UPLOAD_BYTES)
        clip = cv2.VideoCapture(str(target))
        try:
            width = clip.get(cv2.CAP_PROP_FRAME_WIDTH)
            height = clip.get(cv2.CAP_PROP_FRAME_HEIGHT)
            if not clip.isOpened() or not all(
                isfinite(v) and v > 0 for v in (width, height)
            ):
                raise HTTPException(422, "OpenCV could not read the uploaded video.")
            if width * height > 12_000_000:
                raise HTTPException(
                    422, "Use a road clip with frames of 12 megapixels or less."
                )
            if not clip.read()[0]:
                raise HTTPException(
                    422, "OpenCV could not decode the first video frame."
                )
        finally:
            clip.release()
        points = []
        if gps and track_file:
            save(gps, track_file, 5 * 1024 * 1024)
            try:
                points = parse(track_file.read_bytes(), track_file.suffix)
            except (ValueError, ParseError) as exc:
                raise HTTPException(
                    422,
                    "Invalid GPS track. Use increasing ISO timestamps with offsets and valid coordinates.",
                ) from exc
        audit = Audit(
            run_id=vehicle.run_id,
            source=SOURCE,
            vehicle_id=vehicle.id,
            name=name.strip(),
            original_filename=Path(file.filename or "video").name[:255],
            stored_filename=target.name,
            captured_at=instant,
            corridor=corridor,
            sample_fps=sample_fps,
            visibility_cutoff=cutoff,
            redact=redact,
            gps_file=track_file.name if track_file else None,
            status="QUEUED",
            retention_days=retention_days,
        )
        db.add(audit)
        db.flush()
        common = dict(run_id=audit.run_id, source=SOURCE, audit_id=audit.id)
        db.add(EvidenceAsset(**common, kind="Local audit video", size_bytes=size))
        db.add_all(
            GPSPoint(
                **common, **{**p.model_dump(), "timestamp": utc_naive(p.timestamp)}
            )
            for p in points
        )
        job = ProcessingJob(
            **common, engine="Road audit pipeline", status="QUEUED", detail=str(cutoff)
        )
        db.add(job)
        db.flush()
        db.commit()
    except Exception:
        target.unlink(missing_ok=True)
        if track_file:
            track_file.unlink(missing_ok=True)
        raise
    tasks.add_task(run, job.id)
    return {"id": audit.id, "status": audit.status, "job_id": job.id}


@router.post("/audits/demo", status_code=202)
def queue_demo(tasks: BackgroundTasks, db: Session = Depends(get_db)):
    evidence_storage.require()
    if not DEMO:
        raise HTTPException(404, "This exercise is available in the jury workspace.")
    historic = db.scalar(
        select(Audit)
        .filter_by(name="Synthetic clip · jury exercise")
        .where(Audit.status != "EVIDENCE REMOVED")
        .order_by(Audit.id.desc())
        .limit(1)
    )
    if historic:
        return {"id": historic.id, "status": historic.status}
    vehicle = db.scalar(
        select(Vehicle)
        .filter_by(source=SIM, status="Active")
        .order_by(Vehicle.id)
        .limit(1)
    )
    if not vehicle:
        raise HTTPException(
            409, "Load a scenario with an active demonstration vehicle."
        )
    segment = db.scalar(
        select(Segment)
        .filter_by(source=SIM, corridor=vehicle.corridor)
        .order_by(Segment.id)
        .limit(1)
    )
    if not segment:
        raise HTTPException(409, "Load a scenario with a road on this corridor.")
    filename = uuid4().hex + ".avi"
    target = VIDEO_DIR / filename
    capture = datetime(2025, 11, 4, 19)
    try:
        writer = cv2.VideoWriter(
            str(target), cv2.VideoWriter_fourcc(*"MJPG"), 5, (480, 270)
        )
        try:
            if not writer.isOpened():
                raise HTTPException(
                    503, "The local OpenCV MJPEG encoder is unavailable."
                )
            for index in range(30):
                frame = np.full((270, 480, 3), 22 + index, dtype=np.uint8)
                cv2.fillConvexPoly(
                    frame,
                    np.array([[190, 90], [290, 90], [470, 269], [10, 269]]),
                    (56, 56, 56),
                )
                cv2.line(frame, (240, 100), (240, 255), (156, 156, 156), 2)
                cv2.circle(frame, (222 + index, 125 + index), 7, (245, 245, 245), -1)
                cv2.putText(
                    frame,
                    "SYNTHETIC OPTICS TEST",
                    (22, 39),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    (215, 232, 230),
                    1,
                )
                writer.write(frame)
        finally:
            writer.release()
        audit = Audit(
            run_id=vehicle.run_id,
            source=SOURCE,
            vehicle_id=vehicle.id,
            corridor=vehicle.corridor,
            name="Synthetic clip · jury exercise",
            original_filename="synthetic-optics.avi",
            stored_filename=filename,
            captured_at=capture,
            sample_fps=5,
            redact=True,
            status="QUEUED",
            retention_days=7,
        )
        db.add(audit)
        db.flush()
        link = {"run_id": audit.run_id, "audit_id": audit.id}
        db.add(
            EvidenceAsset(
                **link,
                source=SIM,
                kind="Synthetic optical test",
                size_bytes=target.stat().st_size,
            )
        )
        (start_x, start_y), (end_x, end_y) = segment.coordinates[:2]
        for offset, ratio in ((0, 0.15), (6, 0.5)):
            db.add(
                GPSPoint(
                    **link,
                    source=SIM,
                    timestamp=capture + timedelta(seconds=offset),
                    latitude=start_y + (end_y - start_y) * ratio,
                    longitude=start_x + (end_x - start_x) * ratio,
                    accuracy=None,
                )
            )
        job = ProcessingJob(
            **link,
            source=SOURCE,
            engine="Road audit pipeline",
            status="QUEUED",
            detail="55",
        )
        db.add(job)
        db.flush()
        db.commit()
    except Exception:
        target.unlink(missing_ok=True)
        raise
    tasks.add_task(run, job.id)
    return {"id": audit.id, "job_id": job.id, "status": "QUEUED"}


def run(job_id):
    with SessionLocal.begin() as db:
        claimed = db.execute(
            update(ProcessingJob)
            .where(ProcessingJob.id == job_id, ProcessingJob.status == "QUEUED")
            .values(status="PROCESSING")
        )
        if not claimed.rowcount:
            return
        job = db.get(ProcessingJob, job_id)
        audit = db.get(Audit, job.audit_id)
        audit.status = "PROCESSING"
        vehicle = db.get(Vehicle, audit.vehicle_id)
        cutoff = int(job.detail) if job.detail.isdigit() else audit.visibility_cutoff
        positions = list(
            db.scalars(
                select(GPSPoint)
                .filter_by(audit_id=audit.id)
                .order_by(GPSPoint.timestamp)
            )
        )
        track = Track(
            [
                Position(
                    timestamp=p.timestamp.replace(tzinfo=UTC),
                    latitude=p.latitude,
                    longitude=p.longitude,
                    accuracy=p.accuracy,
                    speed=p.speed,
                )
                for p in positions
            ]
        )
        segments = list(
            db.scalars(
                select(Segment).filter_by(
                    run_id=audit.run_id,
                    source="OPEN_MAP_REFERENCE",
                    corridor=audit.corridor,
                )
            )
        )
    path = DERIVED / str(audit.id)

    def progress(value):
        with SessionLocal.begin() as db:
            db.get(ProcessingJob, job_id).progress = value

    try:
        path.mkdir(parents=True, exist_ok=True)
        synthetic = audit.original_filename == "synthetic-optics.avi" and DEMO
        model = (
            ROOT / "models/yolov8n.pt"
            if not synthetic and health()["yolo_available"]
            else None
        )
        rows, result = analyse(
            evidence_path(audit.stored_filename),
            audit.sample_fps,
            audit.captured_at,
            track,
            model,
            audit.redact,
            path,
            progress,
            cutoff,
        )
        touched = set()
        with SessionLocal.begin() as db:
            for item in rows:
                segment = match(item["positioning"], segments)
                row = FrameEvidence(
                    run_id=audit.run_id,
                    source=SOURCE,
                    audit_id=audit.id,
                    segment_id=segment,
                    **item,
                )
                db.add(row)
                if segment:
                    touched.add(segment)
                if row.finding != "Sampled evidence":
                    db.add(
                        RoadEvent(
                            run_id=audit.run_id,
                            source=SOURCE,
                            segment_id=segment,
                            event_type=row.finding,
                            description=f"Audit {audit.id} · {row.offset_seconds}s",
                            observed_at=row.timestamp,
                            confidence=row.confidence,
                        )
                    )
            db.flush()
            for segment in touched:
                recalculate(db, db.get(Segment, segment))
            current = db.get(Audit, audit.id)
            current.status = "COMPLETED"
            current.result_json = json.dumps(
                {
                    **result,
                    "linked_segments": sorted(touched),
                    "gps_points": len(positions),
                    "input_source": SIM if synthetic else SOURCE,
                    "evidence_frames": len(rows),
                }
            )
            if vehicle:
                db.get(Vehicle, vehicle.id).last_sync = datetime.now(UTC)
            job = db.get(ProcessingJob, job_id)
            job.status, job.progress, job.detail = "COMPLETED", 100, ""
    except Exception:
        import logging

        logging.getLogger(__name__).exception("Audit %s failed", audit.id)
        with SessionLocal.begin() as db:
            job = db.get(ProcessingJob, job_id)
            job.status, job.detail = (
                "FAILED",
                "Check the video codec, local inference setup and evidence storage.",
            )
            current = db.get(Audit, audit.id)
            current.status = "FAILED"
            current.result_json = json.dumps({"error": job.detail})


@router.get("/audits/{audit_id}/video")
def video(audit_id: int, db: Session = Depends(get_db)):
    require_original_access(db)
    audit = db.get(Audit, audit_id)
    if not audit or audit.source != SOURCE or audit.status == "EVIDENCE REMOVED":
        raise HTTPException(404, "Video unavailable.")
    path = evidence_path(audit.stored_filename)
    if not path.is_file():
        raise HTTPException(404, "Video unavailable.")
    return FileResponse(path)


@router.get("/evidence/{frame_id}/image")
def image(frame_id: int, db: Session = Depends(get_db)):
    row = db.get(FrameEvidence, frame_id)
    if not row or not row.disk_name:
        raise HTTPException(404, "Evidence frame unavailable.")
    audit = db.get(Audit, row.audit_id)
    if audit and not audit.redact:
        require_original_access(db)
    path = evidence_path(row.disk_name, DERIVED / str(row.audit_id))
    if not path.is_file():
        raise HTTPException(404, "Evidence frame unavailable.")
    return FileResponse(path, media_type="image/jpeg")


@router.delete("/audits/{audit_id}/evidence")
def erase(audit_id: int, db: Session = Depends(get_db)):
    evidence_storage.require()
    audit = db.get(Audit, audit_id)
    if not audit or audit.source != SOURCE:
        raise HTTPException(404, "Upload unavailable.")
    if audit.status in {"QUEUED", "PROCESSING"}:
        raise HTTPException(409, "Wait for the current analysis to finish.")
    remove_files(db, audit)
    db.commit()
    return {"removed": True}


def remove_files(db, audit):
    touched = set(
        db.scalars(select(FrameEvidence.segment_id).filter_by(audit_id=audit.id))
    )
    for name in [audit.stored_filename, audit.gps_file]:
        if name:
            evidence_path(name).unlink(missing_ok=True)
    path = DERIVED / str(audit.id)
    if path.is_dir():
        for file in path.glob("*.jpg"):
            file.unlink(missing_ok=True)
        path.rmdir()
    for entity in (GPSPoint, FrameEvidence, EvidenceAsset):
        db.execute(delete(entity).where(entity.audit_id == audit.id))
    audit.status = "EVIDENCE REMOVED"
    audit.gps_file = None
    db.flush()
    for segment_id in touched - {None}:
        segment = db.get(Segment, segment_id)
        if segment:
            recalculate(db, segment)


def expire_evidence():
    today = datetime.now(UTC).replace(tzinfo=None)
    with SessionLocal.begin() as db:
        guard_transaction(db)
        rows = db.scalars(
            select(Audit).where(
                Audit.source == SOURCE,
                Audit.status.in_(["UPLOADED", "COMPLETED", "ANALYSED", "FAILED"]),
            )
        )
        for audit in rows:
            if (
                audit.uploaded_at.replace(tzinfo=None)
                + timedelta(days=audit.retention_days)
                <= today
            ):
                remove_files(db, audit)


def recover_jobs():
    with SessionLocal.begin() as db:
        guard_transaction(db)
        failed = list(db.scalars(select(ProcessingJob).filter_by(status="PROCESSING")))
        for job in failed:
            job.status = "FAILED"
            job.detail = "Processing was interrupted by shutdown. Retry when the workspace is ready."
            db.get(Audit, job.audit_id).status = "FAILED"
        queued = list(
            db.scalars(
                select(ProcessingJob.id).filter_by(
                    status="QUEUED", engine="Road audit pipeline"
                )
            )
        )
    for job_id in queued:
        run(job_id)


@router.post("/audits/{audit_id}/retry", status_code=202)
def retry(audit_id: int, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    audit = db.get(Audit, audit_id)
    if not audit or audit.captured_at is None or audit.source != SOURCE:
        raise HTTPException(404, "Queued audit unavailable.")
    if audit.status != "FAILED":
        raise HTTPException(409, "Only a failed audit can be retried.")
    if not evidence_path(audit.stored_filename).is_file():
        raise HTTPException(409, "The original clip is missing. Upload it again.")
    job = ProcessingJob(
        run_id=audit.run_id,
        source=audit.source,
        audit_id=audit.id,
        engine="Road audit pipeline",
        status="QUEUED",
        detail=str(audit.visibility_cutoff),
    )
    audit.status = "QUEUED"
    audit.result_json = None
    db.add(job)
    db.flush()
    db.commit()
    tasks.add_task(run, job.id)
    return {"id": audit_id, "job_id": job.id, "status": "QUEUED"}


@router.get("/audits/{audit_id}/track")
def gps_track(audit_id: int, db: Session = Depends(get_db)):
    if not db.get(Audit, audit_id):
        raise HTTPException(404, "Audit unavailable.")
    return list(
        db.scalars(
            select(GPSPoint).filter_by(audit_id=audit_id).order_by(GPSPoint.timestamp)
        )
    )
