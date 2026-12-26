"""Persisted ingestion workflow with bounded file storage and background analysis."""

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4
from xml.etree.ElementTree import ParseError

import cv2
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
from sqlalchemy import delete, select, text, update
from sqlalchemy.orm import Session

from .assessments import match, recalculate
from .database import DEMO, ROOT, SessionLocal, get_db
from .diagnostics import health
from .evidence import FrameEvidence, GPSPoint
from .field import EvidenceAsset, ProcessingJob, Vehicle
from .gps import Position, Track, parse, utc_naive
from .ingestion import ALLOWED_VIDEO_EXTENSIONS, MAX_UPLOAD_BYTES, VIDEO_DIR
from .models import Audit, RoadEvent, Segment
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
    if DEMO:
        raise HTTPException(403, "Use the private workspace for original footage.")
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
            if not clip.isOpened() or not clip.read()[0]:
                raise HTTPException(422, "OpenCV could not read the uploaded video.")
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
        cutoff = int(job.detail) if job.detail.isdigit() else 55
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
    path.mkdir(parents=True, exist_ok=True)

    def progress(value):
        with SessionLocal.begin() as db:
            db.get(ProcessingJob, job_id).progress = value

    try:
        model = ROOT / "models/yolov8n.pt" if health()["yolo_available"] else None
        rows, result = analyse(
            VIDEO_DIR / audit.stored_filename,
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
    audit = db.get(Audit, audit_id)
    if (
        not audit
        or audit.source != SOURCE
        or not (VIDEO_DIR / audit.stored_filename).is_file()
    ):
        raise HTTPException(404, "Video unavailable.")
    return FileResponse(VIDEO_DIR / audit.stored_filename)


@router.get("/evidence/{frame_id}/image")
def image(frame_id: int, db: Session = Depends(get_db)):
    row = db.get(FrameEvidence, frame_id)
    if not row or not row.disk_name:
        raise HTTPException(404, "Evidence frame unavailable.")
    path = DERIVED / str(row.audit_id) / row.disk_name
    if not path.is_file():
        raise HTTPException(404, "Evidence frame unavailable.")
    return FileResponse(path, media_type="image/jpeg")


@router.delete("/audits/{audit_id}/evidence")
def erase(audit_id: int, db: Session = Depends(get_db)):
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
            (VIDEO_DIR / name).unlink(missing_ok=True)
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
        db.execute(text("BEGIN IMMEDIATE"))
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
        db.execute(text("BEGIN IMMEDIATE"))
        failed = list(
            db.scalars(
                select(ProcessingJob).filter_by(
                    status="PROCESSING", engine="Road audit pipeline"
                )
            )
        )
        for job in failed:
            job.status = "FAILED"
            job.detail = "Processing was interrupted by shutdown. Re-upload to retry."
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


@router.get("/audits/{audit_id}/track")
def gps_track(audit_id: int, db: Session = Depends(get_db)):
    if not db.get(Audit, audit_id):
        raise HTTPException(404, "Audit unavailable.")
    return list(
        db.scalars(
            select(GPSPoint).filter_by(audit_id=audit_id).order_by(GPSPoint.timestamp)
        )
    )
