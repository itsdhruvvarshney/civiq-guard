from __future__ import annotations
import csv
import json
import importlib.util
import os
import shutil
import uuid
import cv2
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import Body, Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from .database import Base, DATA_DIR, SessionLocal, engine, get_db
from .engines import analyse_visibility_video, analyse_road_users_with_yolo, calculate_risk_score, screen_geojson_curves
from .models import Audit, Incident, Intervention, RoadEvent, Segment, utcnow
from .schemas import IncidentUpdate, InterventionUpdate, RiskComponents, SOSCreate

ROOT = Path(__file__).resolve().parents[1]
VIDEO_DIR = DATA_DIR / "videos"
GEOMETRY_DIR = DATA_DIR / "geometry"
VIDEO_DIR.mkdir(parents=True, exist_ok=True)
GEOMETRY_DIR.mkdir(parents=True, exist_ok=True)
MAX_UPLOAD_BYTES = 250 * 1024 * 1024
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}

app = FastAPI(
    title="CIVIQ GUARD API",
    description="Evidence-first rural road risk intelligence proof of concept. Demo fixtures are explicitly labelled.",
    version="0.1.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _now_iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    # SQLite does not preserve timezone metadata for DateTime columns.
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _segment_dict(segment: Segment) -> dict[str, Any]:
    return {
        "id": segment.id,
        "road": segment.road,
        "km_start": segment.km_start,
        "km_end": segment.km_end,
        "length_km": segment.length_km,
        "risk_score": segment.risk_score,
        "risk_level": segment.risk_level,
        "confidence": segment.confidence,
        "factors": json.loads(segment.factors_json or "[]"),
        "source": segment.source,
        "geometry_status": segment.geometry_status,
        "updated_at": _now_iso(segment.updated_at),
    }


def _event_dict(event: RoadEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "segment_id": event.segment_id,
        "event_type": event.event_type,
        "description": event.description,
        "confidence": event.confidence,
        "source": event.source,
        "verified": event.verified,
        "observed_at": _now_iso(event.observed_at),
    }


def _intervention_dict(item: Intervention) -> dict[str, Any]:
    return {
        "id": item.id,
        "segment_id": item.segment_id,
        "title": item.title,
        "category": item.category,
        "quantity": item.quantity,
        "unit_cost_inr": item.unit_cost_inr,
        "estimated_cost_inr": round(item.quantity * item.unit_cost_inr, 2),
        "status": item.status,
        "basis": item.basis,
    }


def _incident_dict(item: Incident) -> dict[str, Any]:
    return {
        "id": item.id,
        "incident_type": item.incident_type,
        "segment_id": item.segment_id,
        "severity": item.severity,
        "status": item.status,
        "location_label": item.location_label,
        "details": item.details,
        "source": item.source,
        "created_at": _now_iso(item.created_at),
    }


def seed_demo_data(db: Session) -> None:
    """Seed clearly identified sample records once, for a usable first-run dashboard."""
    if db.scalar(select(func.count()).select_from(Segment)):
        return
    segment_rows = [
        ("SEG-024", 18.4, 19.1, 0.7, 87, "HIGH", 92, [("Traffic exposure", 32), ("Geometry screening", 24), ("Visibility indicator", 18), ("Vulnerable users", 15), ("Animal presence", 11)]),
        ("SEG-021", 12.0, 12.6, 0.6, 76, "HIGH", 84, [("Traffic exposure", 30), ("Geometry screening", 22), ("Visibility indicator", 16), ("Vulnerable users", 20), ("Animal presence", 12)]),
        ("SEG-029", 24.8, 25.6, 0.8, 73, "HIGH", 81, [("Traffic exposure", 27), ("Geometry screening", 19), ("Visibility indicator", 18), ("Vulnerable users", 21), ("Animal presence", 15)]),
        ("SEG-015", 15.2, 15.9, 0.7, 58, "MODERATE", 63, [("Traffic exposure", 28), ("Geometry screening", 18), ("Visibility indicator", 17), ("Vulnerable users", 23), ("Animal presence", 14)]),
        ("SEG-018", 6.2, 9.8, 3.6, 28, "SAFE", 74, [("Traffic exposure", 25), ("Geometry screening", 12), ("Visibility indicator", 12), ("Vulnerable users", 29), ("Animal presence", 22)]),
        ("SEG-032", 28.1, 28.9, 0.8, 26, "SAFE", 69, [("Traffic exposure", 22), ("Geometry screening", 13), ("Visibility indicator", 18), ("Vulnerable users", 25), ("Animal presence", 22)]),
    ]
    for seg_id, start, end, length, score, level, confidence, factors in segment_rows:
        db.add(Segment(
            id=seg_id,
            road="NH-27 (Illustrative rural stretch)",
            km_start=start,
            km_end=end,
            length_km=length,
            risk_score=score,
            risk_level=level,
            confidence=confidence,
            factors_json=json.dumps([{"label": k, "value": v} for k, v in factors]),
            source="DEMO FIXTURE",
            geometry_status="Illustrative only — import verified GeoJSON / field survey",
        ))
    db.flush()

    event_rows = [
        ("SEG-024", "ANIMAL_PRESENCE", "Livestock detected in the road region in sample footage.", .91),
        ("SEG-024", "ROAD_USER_EXPOSURE", "Motorcycle and animal detections co-occur in the sample road region.", .89),
        ("SEG-024", "LOW_VISIBILITY", "Sample night clip has elevated underexposure indicator.", .86),
        ("SEG-024", "CURVE_CANDIDATE", "Illustrative mapped bend flagged for field verification.", .78),
        ("SEG-021", "ROAD_USER_EXPOSURE", "Pedestrian presence in the sample road region.", .83),
        ("SEG-021", "LOW_VISIBILITY", "Night-time contrast indicator below configured demo threshold.", .79),
        ("SEG-029", "CURVE_CANDIDATE", "Potential curve candidate from illustrative geometry.", .82),
        ("SEG-029", "ANIMAL_PRESENCE", "Animal presence in sample observation.", .87),
        ("SEG-015", "ROAD_USER_EXPOSURE", "Cyclist presence in sample observation.", .80),
        ("SEG-018", "ROUTINE_OBSERVATION", "No priority hazard recorded in the sample fixture.", .72),
        ("SEG-032", "ROUTINE_OBSERVATION", "No priority hazard recorded in the sample fixture.", .70),
        (None, "SYSTEM_NOTE", "Dashboard is populated with illustrative demo fixtures; replace with verified field data.", 1.0),
    ]
    for seg_id, kind, detail, confidence in event_rows:
        db.add(RoadEvent(segment_id=seg_id, event_type=kind, description=detail, confidence=confidence, source="DEMO FIXTURE", verified=False))

    interventions = [
        ("SEG-024", "Solar speed-feedback pole", "SPEED MANAGEMENT", 2, 18500, "Planning range only; final scope requires radar specification and authority approval."),
        ("SEG-024", "Reflective curve warning / chevron review", "SIGNAGE", 4, 1100, "Quantity and spacing subject to surveyed curve geometry and applicable IRC guidance."),
        ("SEG-024", "High-visibility road marking inspection", "ROAD MARKING", 1, 4200, "Planning allowance only; site measurement and local Schedule of Rates required."),
        ("SEG-021", "Night visibility and sign inspection", "VISIBILITY", 1, 2500, "Inspection proposal; not a supplier quotation."),
    ]
    for seg_id, title, category, qty, cost, basis in interventions:
        db.add(Intervention(segment_id=seg_id, title=title, category=category, quantity=qty, unit_cost_inr=cost, status="PROPOSED", basis=basis))

    incidents = [
        ("Road accident candidate", "SEG-024", "HIGH", "Demo segment SEG-024 · location not geocoded", "Illustrative incident review item. Not a real emergency notification."),
        ("Vehicle breakdown report", "SEG-018", "MEDIUM", "Demo segment SEG-018 · location not geocoded", "Illustrative breakdown record for UI testing."),
        ("Road blockage report", "SEG-021", "MEDIUM", "Demo segment SEG-021 · location not geocoded", "Illustrative road blockage record for UI testing."),
    ]
    for title, seg_id, severity, location, details in incidents:
        db.add(Incident(incident_type=title, segment_id=seg_id, severity=severity, status="PENDING REVIEW", location_label=location, details=details, source="DEMO FIXTURE"))
    db.commit()


Base.metadata.create_all(bind=engine)
with SessionLocal() as _db:
    seed_demo_data(_db)


@app.get("/")
def root():
    return {"name": "CIVIQ GUARD API", "docs": "/docs", "api": "/api/health"}


@app.get("/api/health")
def health():
    yolo_available = importlib.util.find_spec("ultralytics") is not None and (ROOT / "models" / "yolov8n.pt").exists()
    return {
        "status": "ok",
        "service": "CIVIQ GUARD API",
        "mode": "LOCAL PROTOTYPE",
        "opencv_available": True,
        "yolo_available": yolo_available,
        "yolo_note": "Local ultralytics installation and models/yolov8n.pt required." if not yolo_available else "Local YOLO weights found.",
        "radar_connected": False,
        "dispatch_connected": False,
        "data_notice": "Seeded dashboard records are labelled DEMO FIXTURE. No live fleet, radar, police, or hospital feed is connected.",
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/overview")
def overview(db: Session = Depends(get_db)):
    segments = list(db.scalars(select(Segment)).all())
    events = list(db.scalars(select(RoadEvent)).all())
    incidents = list(db.scalars(select(Incident)).all())
    interventions = list(db.scalars(select(Intervention)).all())
    by_level = {level: sum(1 for s in segments if s.risk_level == level) for level in ["HIGH", "MODERATE", "SAFE"]}
    total_km = round(sum(s.length_km for s in segments), 2)
    avg_score = round(sum(s.risk_score for s in segments) / len(segments), 1) if segments else 0
    return {
        "segments_total": len(segments),
        "high_risk_segments": by_level["HIGH"],
        "moderate_risk_segments": by_level["MODERATE"],
        "safe_segments": by_level["SAFE"],
        "events_total": len(events),
        "incidents_open": sum(1 for i in incidents if i.status == "PENDING REVIEW"),
        "incidents_total": len(incidents),
        "interventions_total": len(interventions),
        "interventions_deployed": sum(1 for i in interventions if i.status == "DEPLOYED"),
        "total_demo_length_km": total_km,
        "average_priority_score": avg_score,
        "dataset_label": "ILLUSTRATIVE DEMO DATA" if all(s.source == "DEMO FIXTURE" for s in segments) else "MIXED / USER DATA",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/segments")
def get_segments(db: Session = Depends(get_db)):
    segments = db.scalars(select(Segment).order_by(desc(Segment.risk_score))).all()
    counts = db.scalar(select(func.count()).select_from(Segment))
    return {"items": [_segment_dict(s) for s in segments], "total": counts or 0}


@app.get("/api/segments/{segment_id}")
def get_segment(segment_id: str, db: Session = Depends(get_db)):
    segment = db.get(Segment, segment_id)
    if not segment:
        raise HTTPException(status_code=404, detail="Segment not found")
    result = _segment_dict(segment)
    result["events"] = [_event_dict(e) for e in db.scalars(select(RoadEvent).where(RoadEvent.segment_id == segment_id).order_by(desc(RoadEvent.observed_at))).all()]
    result["interventions"] = [_intervention_dict(i) for i in db.scalars(select(Intervention).where(Intervention.segment_id == segment_id)).all()]
    return result


@app.get("/api/events")
def get_events(limit: int = 50, db: Session = Depends(get_db)):
    rows = db.scalars(select(RoadEvent).order_by(desc(RoadEvent.observed_at)).limit(min(max(limit, 1), 200))).all()
    return {"items": [_event_dict(e) for e in rows]}


@app.get("/api/audits")
def get_audits(db: Session = Depends(get_db)):
    rows = db.scalars(select(Audit).order_by(desc(Audit.uploaded_at))).all()
    return {"items": [{"id": a.id, "filename": a.original_filename, "status": a.status, "source": a.source, "uploaded_at": _now_iso(a.uploaded_at), "result": json.loads(a.result_json) if a.result_json else None} for a in rows]}


@app.post("/api/audits/upload")
async def upload_audit_video(file: UploadFile = File(...), db: Session = Depends(get_db)):
    original_name = Path(file.filename or "road-video").name
    suffix = Path(original_name).suffix.lower()
    if suffix not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(status_code=415, detail=f"Unsupported video type. Allowed: {', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))}")
    stored_name = f"{uuid.uuid4().hex}{suffix}"
    target = VIDEO_DIR / stored_name
    written = 0
    try:
        with target.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Video exceeds the 250 MB prototype upload limit.")
                output.write(chunk)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    if written == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    row = Audit(original_filename=original_name, stored_filename=stored_name, status="UPLOADED", source="USER UPLOAD")
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "filename": row.original_filename, "size_bytes": written, "status": row.status, "message": "Video stored. Run analysis to calculate actual OpenCV metrics."}


@app.post("/api/audits/{audit_id}/analyse")
def analyse_audit(audit_id: int, db: Session = Depends(get_db)):
    audit = db.get(Audit, audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
    path = VIDEO_DIR / audit.stored_filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Uploaded video file is missing")
    audit.status = "PROCESSING"
    db.commit()
    try:
        result = analyse_visibility_video(path)
        yolo_available = importlib.util.find_spec("ultralytics") is not None and (ROOT / "models" / "yolov8n.pt").exists()
        result["road_user_detection"] = {
            "status": "READY" if yolo_available else "NOT CONFIGURED",
            "note": "YOLO + ByteTrack can be enabled after installing the optional ultralytics package and placing the approved weights at models/yolov8n.pt." if not yolo_available else "Weights detected. Detection is not run by this photometric-only endpoint.",
        }
        result["source"] = "USER UPLOAD"
        audit.result_json = json.dumps(result)
        audit.status = "ANALYSED"
        db.commit()
    except (ValueError, cv2.error) as exc:  # type: ignore[name-defined]
        audit.status = "FAILED"
        audit.result_json = json.dumps({"error": str(exc)})
        db.commit()
        raise HTTPException(status_code=422, detail=str(exc))
    return {"id": audit.id, "filename": audit.original_filename, "status": audit.status, "result": result}


@app.post("/api/audits/{audit_id}/detect")
def detect_audit_road_users(audit_id: int, db: Session = Depends(get_db)):
    audit = db.get(Audit, audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found")
    path = VIDEO_DIR / audit.stored_filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Uploaded video file is missing")
    model_path = ROOT / "models" / "yolov8n.pt"
    if importlib.util.find_spec("ultralytics") is None or not model_path.exists():
        raise HTTPException(status_code=409, detail="YOLO is not configured. Install ultralytics and add models/yolov8n.pt first.")
    try:
        result = analyse_road_users_with_yolo(path, model_path)
    except (RuntimeError, ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    audit_result = json.loads(audit.result_json) if audit.result_json else {}
    audit_result["road_user_detection"] = result
    audit.result_json = json.dumps(audit_result)
    audit.status = "ANALYSED"
    db.commit()
    return {"id": audit.id, "filename": audit.original_filename, "road_user_detection": result}


@app.get("/api/uploads/{stored_filename}")
def serve_upload(stored_filename: str):
    safe_name = Path(stored_filename).name
    path = VIDEO_DIR / safe_name
    if not path.exists() or path.parent != VIDEO_DIR:
        raise HTTPException(status_code=404, detail="Upload not found")
    return FileResponse(path)


@app.get("/api/interventions")
def get_interventions(db: Session = Depends(get_db)):
    rows = db.scalars(select(Intervention).order_by(Intervention.segment_id, Intervention.id)).all()
    return {"items": [_intervention_dict(i) for i in rows]}


@app.patch("/api/interventions/{intervention_id}")
def update_intervention(intervention_id: int, payload: InterventionUpdate, db: Session = Depends(get_db)):
    item = db.get(Intervention, intervention_id)
    if not item:
        raise HTTPException(status_code=404, detail="Intervention not found")
    if payload.status is not None:
        allowed = {"PROPOSED", "AWAITING FIELD VERIFICATION", "APPROVED", "DEPLOYED", "REJECTED"}
        if payload.status not in allowed:
            raise HTTPException(status_code=422, detail=f"Status must be one of: {', '.join(sorted(allowed))}")
        item.status = payload.status
    if payload.quantity is not None:
        item.quantity = payload.quantity
    if payload.unit_cost_inr is not None:
        item.unit_cost_inr = payload.unit_cost_inr
    db.commit()
    db.refresh(item)
    return _intervention_dict(item)


@app.get("/api/incidents")
def get_incidents(db: Session = Depends(get_db)):
    rows = db.scalars(select(Incident).order_by(desc(Incident.created_at))).all()
    return {"items": [_incident_dict(i) for i in rows]}


@app.post("/api/incidents/sos")
def create_test_sos(payload: SOSCreate, db: Session = Depends(get_db)):
    if payload.segment_id and not db.get(Segment, payload.segment_id):
        raise HTTPException(status_code=404, detail="Segment not found")
    incident = Incident(
        incident_type="Manual SOS — test event",
        segment_id=payload.segment_id,
        severity=payload.severity.upper(),
        status="PENDING REVIEW",
        location_label=payload.location_label,
        details=payload.details,
        source="LOCAL TEST — NO DISPATCH",
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return {**_incident_dict(incident), "notice": "Test event stored locally only. No emergency service, police, ambulance, or external contact was notified."}


@app.patch("/api/incidents/{incident_id}")
def update_incident(incident_id: int, payload: IncidentUpdate, db: Session = Depends(get_db)):
    item = db.get(Incident, incident_id)
    if not item:
        raise HTTPException(status_code=404, detail="Incident not found")
    allowed = {"PENDING REVIEW", "VERIFIED", "FALSE ALERT", "CLOSED"}
    if payload.status not in allowed:
        raise HTTPException(status_code=422, detail=f"Status must be one of: {', '.join(sorted(allowed))}")
    item.status = payload.status
    db.commit()
    db.refresh(item)
    return _incident_dict(item)


@app.post("/api/geometry/screen")
def upload_and_screen_geometry(payload: dict[str, Any] = Body(...)):
    if payload.get("type") not in {"FeatureCollection", "Feature"}:
        raise HTTPException(status_code=422, detail="Expected a GeoJSON Feature or FeatureCollection.")
    try:
        result = screen_geojson_curves(payload)
    except (KeyError, TypeError, ValueError, IndexError) as exc:
        raise HTTPException(status_code=422, detail=f"Invalid GeoJSON geometry: {exc}") from exc
    (GEOMETRY_DIR / "latest_screening.json").write_text(json.dumps({"result": result, "geojson": payload}, indent=2), encoding="utf-8")
    return result


@app.post("/api/risk/score")
def compute_risk_score(payload: RiskComponents):
    values = payload.model_dump()
    score = calculate_risk_score(values)
    return {
        "priority_score": score,
        "risk_band": "HIGH" if score >= 70 else "MODERATE" if score >= 40 else "LOW",
        "evidence_confidence": payload.confidence,
        "weights": {"hazard": .30, "visibility": .25, "geometry": .20, "exposure": .15, "local_evidence": .10},
        "notice": "Configurable priority index, not an accident probability. Weights require field validation.",
    }


@app.get("/api/reports/export.csv")
def export_csv(db: Session = Depends(get_db)):
    segments = db.scalars(select(Segment).order_by(desc(Segment.risk_score))).all()
    def rows():
        from io import StringIO
        output = StringIO()
        writer = csv.writer(output)
        writer.writerow(["segment_id", "road", "km_start", "km_end", "length_km", "risk_score", "risk_level", "evidence_confidence", "source", "geometry_status"])
        yield output.getvalue()
        output.seek(0); output.truncate(0)
        for item in segments:
            writer.writerow([item.id, item.road, item.km_start, item.km_end, item.length_km, item.risk_score, item.risk_level, item.confidence, item.source, item.geometry_status])
            yield output.getvalue()
            output.seek(0); output.truncate(0)
    return StreamingResponse(rows(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=civiq-guard-segments.csv"})


@app.get("/api/reports/summary")
def report_summary(db: Session = Depends(get_db)):
    summary = overview(db)
    events_by_type = db.execute(select(RoadEvent.event_type, func.count(RoadEvent.id)).group_by(RoadEvent.event_type)).all()
    return {"overview": summary, "event_distribution": [{"event_type": name, "count": count} for name, count in events_by_type], "generated_at": datetime.now(timezone.utc).isoformat(), "note": "This report reflects currently stored prototype data. Demo fixtures are not field observations."}
