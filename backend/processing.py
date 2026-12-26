"""Local, synchronous clip processing. Keep inference separate from simulated audits."""

import json
import os
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .database import ROOT, get_db
from .diagnostics import health
from .engines import analyse_road_users_with_yolo, analyse_visibility_video
from .field import DetectionEvent, ProcessingJob
from .ingestion import evidence_path
from .models import Audit

os.environ["YOLO_OFFLINE"] = "true"
os.environ["YOLO_AUTOINSTALL"] = "false"
router = APIRouter()


@router.post("/api/audits/{audit_id}/{operation}")
def process(
    audit_id: int,
    operation: Literal["analyse", "detect"],
    db: Session = Depends(get_db),
):
    audit = db.get(Audit, audit_id)
    if not audit or audit.source != "VIDEO_INFERENCE":
        raise HTTPException(
            404, "Select a local upload. Scenario evidence contains metadata only."
        )
    if audit.captured_at is not None and audit.vehicle_id is not None:
        raise HTTPException(
            409, "Use Fleet & Audits to view or retry this queued audit."
        )
    if audit.status == "PROCESSING":
        raise HTTPException(409, "This clip is already being processed.")
    path = evidence_path(audit.stored_filename)
    if not path.is_file():
        raise HTTPException(404, "Uploaded file is missing.")
    detect = operation == "detect"
    diagnostic = health()
    if detect and not diagnostic["yolo_available"]:
        raise HTTPException(409, diagnostic["yolo_note"])
    job = ProcessingJob(
        run_id=audit.run_id,
        source=audit.source,
        audit_id=audit.id,
        engine="YOLOv8n + ByteTrack" if detect else "OpenCV",
        status="PROCESSING",
    )
    db.add(job)
    audit.status = "PROCESSING"
    previous = json.loads(audit.result_json or "{}")
    db.commit()
    try:
        if detect:
            detection = analyse_road_users_with_yolo(path, ROOT / "models/yolov8n.pt")
            if not detection["sampled_frames"]:
                raise ValueError("No readable samples.")
            previous["road_user_detection"] = detection
            db.query(DetectionEvent).filter_by(
                run_id=audit.run_id, audit_id=audit.id
            ).delete()
            for label, count in detection["detection_counts_by_class"].items():
                db.add(
                    DetectionEvent(
                        run_id=audit.run_id,
                        audit_id=audit.id,
                        category=label,
                        count=count,
                        source=audit.source,
                    )
                )
        else:
            previous.update(analyse_visibility_video(path))
        previous["source"] = audit.source
        previous.pop("error", None)
        audit.result_json = json.dumps(previous, allow_nan=False)
        audit.status = "ANALYSED"
        job.status = "COMPLETE"
    except Exception as exc:
        job.status = audit.status = "FAILED"
        job.detail = "Cannot process this clip. Check codec, local packages and model compatibility."
        audit.result_json = json.dumps(
            {**json.loads(audit.result_json or "{}"), "error": job.detail}
        )
        db.commit()
        raise HTTPException(422, job.detail) from exc
    db.commit()
    return {
        "id": audit.id,
        "filename": audit.original_filename,
        "source": audit.source,
        "run_id": audit.run_id,
        "result": previous,
        "status": audit.status,
        "road_user_detection": previous.get("road_user_detection"),
    }
