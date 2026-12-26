import csv
import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from .database import DEMO, get_db
from .engines import RISK_WEIGHTS, calculate_risk_score, screen_geojson_curves
from .entities import SIM
from .field import GeometryScreen, Review
from .models import Incident, Intervention, RoadEvent, Segment
from .reports import cell
from .schemas import IncidentUpdate, InterventionUpdate, RiskComponents, SOSCreate

router = APIRouter()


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
        "run_id": segment.run_id,
        "coordinates": segment.coordinates,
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
        "run_id": event.run_id,
        "observation_id": event.observation_id,
        "reviewer_id": event.reviewer_id,
        "verified": event.verified,
        "observed_at": _now_iso(event.observed_at),
    }


def _intervention_dict(item: Intervention) -> dict[str, Any]:
    return {
        "id": item.id,
        "segment_id": item.segment_id,
        "source": item.source,
        "run_id": item.run_id,
        "title": item.title,
        "category": item.category,
        "quantity": item.quantity,
        "unit_cost_inr": item.unit_cost_inr,
        "estimated_cost_inr": round(item.quantity * item.unit_cost_inr, 2),
        "status": item.status,
        "basis": item.basis,
    }


def _incident_dict(item: Incident, disclose_contact: bool = True) -> dict[str, Any]:
    return {
        "id": item.id,
        "incident_type": item.incident_type,
        "segment_id": item.segment_id,
        "severity": item.severity,
        "status": item.status,
        "location_label": item.location_label,
        "details": item.details,
        "latitude": item.latitude,
        "longitude": item.longitude,
        "contact": item.contact if disclose_contact else None,
        "resolution": item.resolution,
        "source": item.source,
        "run_id": item.run_id,
        "created_at": _now_iso(item.created_at),
    }


@router.get("/api/overview")
def overview(db: Session = Depends(get_db)):
    segments = list(db.scalars(select(Segment)).all())
    events = list(db.scalars(select(RoadEvent)).all())
    incidents = list(db.scalars(select(Incident)).all())
    interventions = list(db.scalars(select(Intervention)).all())
    by_level = {
        level: sum(1 for s in segments if s.risk_level == level)
        for level in ["HIGH", "MODERATE", "LOW"]
    }
    total_km = round(sum(s.length_km for s in segments), 2)
    avg_score = (
        round(sum(s.risk_score for s in segments) / len(segments), 1) if segments else 0
    )
    return {
        "segments_total": len(segments),
        "high_risk_segments": by_level["HIGH"],
        "moderate_risk_segments": by_level["MODERATE"],
        "safe_segments": by_level["LOW"],
        "events_total": len(events),
        "incidents_open": sum(1 for i in incidents if i.status == "PENDING REVIEW"),
        "incidents_total": len(incidents),
        "interventions_total": len(interventions),
        "interventions_deployed": sum(
            1 for i in interventions if i.status == "DEPLOYED"
        ),
        "total_demo_length_km": total_km,
        "average_priority_score": avg_score,
        "dataset_label": "ILLUSTRATIVE DEMO DATA"
        if all(s.source == SIM for s in segments)
        else "MIXED / USER DATA",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/api/segments")
def get_segments(db: Session = Depends(get_db)):
    segments = db.scalars(select(Segment).order_by(desc(Segment.risk_score))).all()
    counts = db.scalar(select(func.count()).select_from(Segment))
    return {"items": [_segment_dict(s) for s in segments], "total": counts or 0}


@router.get("/api/segments/{segment_id}")
def get_segment(segment_id: str, db: Session = Depends(get_db)):
    segment = db.get(Segment, segment_id)
    if not segment:
        raise HTTPException(status_code=404, detail="Segment not found")
    result = _segment_dict(segment)
    result["events"] = [
        _event_dict(e)
        for e in db.scalars(
            select(RoadEvent)
            .where(RoadEvent.segment_id == segment_id)
            .order_by(desc(RoadEvent.observed_at))
        ).all()
    ]
    result["interventions"] = [
        _intervention_dict(i)
        for i in db.scalars(
            select(Intervention).where(Intervention.segment_id == segment_id)
        ).all()
    ]
    return result


@router.get("/api/events")
def get_events(limit: int = 50, db: Session = Depends(get_db)):
    rows = db.scalars(
        select(RoadEvent)
        .order_by(desc(RoadEvent.observed_at))
        .limit(min(max(limit, 1), 200))
    ).all()
    return {"items": [_event_dict(e) for e in rows]}


@router.get("/api/interventions")
def get_interventions(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Intervention).order_by(Intervention.segment_id, Intervention.id)
    ).all()
    return {"items": [_intervention_dict(i) for i in rows]}


@router.patch("/api/interventions/{intervention_id}")
def update_intervention(
    intervention_id: int, payload: InterventionUpdate, db: Session = Depends(get_db)
):
    item = db.get(Intervention, intervention_id)
    if not item:
        raise HTTPException(status_code=404, detail="Intervention not found")
    if not payload.model_dump(exclude_none=True):
        raise HTTPException(422, "Supply a quantity, unit cost or decision.")
    if payload.assignee is not None:
        item.assignee = payload.assignee
    if payload.completion_notes is not None:
        item.completion_notes = payload.completion_notes
    if payload.status is not None:
        allowed = {
            "PROPOSED",
            "AWAITING FIELD VERIFICATION",
            "APPROVED",
            "DEPLOYED",
            "REJECTED",
            "COMPLETED",
        }
        if payload.status not in allowed:
            raise HTTPException(
                status_code=422,
                detail=f"Status must be one of: {', '.join(sorted(allowed))}",
            )
        if item.status in {"COMPLETED", "REJECTED"} and payload.status != item.status:
            raise HTTPException(
                409, "A completed or rejected intervention cannot be reopened here."
            )
        if payload.status == "DEPLOYED" and item.status not in {"APPROVED", "DEPLOYED"}:
            raise HTTPException(409, "Approve the intervention before deployment.")
        if payload.status == "COMPLETED" and item.status != "COMPLETED":
            if item.status not in {"APPROVED", "DEPLOYED"}:
                raise HTTPException(
                    409, "Approve the intervention before completing it."
                )
            from .verification import record_completion

            item.completed_at = datetime.now(timezone.utc).replace(tzinfo=None)
            record_completion(db, item)
        item.status = payload.status
    if payload.quantity is not None:
        item.quantity = payload.quantity
    if payload.unit_cost_inr is not None:
        item.unit_cost_inr = payload.unit_cost_inr
    db.add(
        Review(
            source="HUMAN_VERIFIED",
            run_id=db.info["run"],
            user_id=db.info["user"],
            intervention_id=item.id,
            decision=payload.model_dump_json(exclude_none=True),
        )
    )
    db.commit()
    db.refresh(item)
    return _intervention_dict(item)


@router.get("/api/incidents")
def get_incidents(db: Session = Depends(get_db)):
    rows = db.scalars(select(Incident).order_by(desc(Incident.created_at))).all()
    return {"items": [_incident_dict(i, db.info.get("role") != "Viewer") for i in rows]}


@router.post("/api/incidents/sos")
def create_sos(payload: SOSCreate, db: Session = Depends(get_db)):
    if payload.segment_id is not None and not db.get(Segment, payload.segment_id):
        raise HTTPException(status_code=404, detail="Segment not found")
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(422, "Enter both coordinates.")
    exercise = DEMO or payload.exercise
    if not exercise and not (
        payload.latitude is not None
        or payload.segment_id
        or payload.location_label != "Location not verified"
    ):
        raise HTTPException(422, "Enter the location for the reported alert.")
    source = SIM if exercise else "HUMAN_VERIFIED"
    duplicate = db.scalar(
        select(Incident)
        .join(Review, Review.incident_id == Incident.id)
        .filter(
            Incident.source == source,
            Incident.status == "PENDING REVIEW",
            Incident.segment_id == payload.segment_id,
            Incident.severity == payload.severity,
            Incident.location_label == payload.location_label,
            Incident.details == payload.details,
            Incident.latitude == payload.latitude,
            Incident.longitude == payload.longitude,
            Incident.contact == payload.contact,
            Review.user_id == db.info["user"],
            Incident.created_at >= datetime.now(timezone.utc) - timedelta(seconds=60),
        )
        .order_by(Incident.id.desc())
        .limit(1)
    )
    if duplicate:
        return sos_receipt(duplicate, exercise)
    incident = Incident(
        latitude=payload.latitude,
        longitude=payload.longitude,
        contact=payload.contact,
        run_id=db.info["run"],
        incident_type="Manual SOS — test event"
        if exercise
        else "Manual SOS — operator report",
        segment_id=payload.segment_id,
        severity=payload.severity.upper(),
        status="PENDING REVIEW",
        location_label=payload.location_label,
        details=payload.details,
        source=SIM if exercise else "HUMAN_VERIFIED",
    )
    db.add(incident)
    db.flush()
    db.add(
        Review(
            run_id=db.info["run"],
            user_id=db.info["user"],
            incident_id=incident.id,
            decision=json.dumps({"status": incident.status}),
            source="HUMAN_VERIFIED",
        )
    )
    db.commit()
    db.refresh(incident)
    return sos_receipt(incident, exercise)


def sos_receipt(incident, exercise):
    return {
        **_incident_dict(incident),
        "provenance": incident.source,
        "source": "LOCAL TEST — NO DISPATCH" if exercise else incident.source,
        "notice": "Alert stored locally for review. No emergency service was notified. Call emergency services directly if help is needed.",
    }


@router.patch("/api/incidents/{incident_id}")
def update_incident(
    incident_id: int, payload: IncidentUpdate, db: Session = Depends(get_db)
):
    item = db.get(Incident, incident_id)
    if not item:
        raise HTTPException(status_code=404, detail="Incident not found")
    allowed = {"PENDING REVIEW", "ACKNOWLEDGED", "VERIFIED", "FALSE ALERT", "CLOSED"}
    if payload.status not in allowed:
        raise HTTPException(
            status_code=422,
            detail=f"Status must be one of: {', '.join(sorted(allowed))}",
        )
    item.status = payload.status
    if payload.resolution is not None:
        item.resolution = payload.resolution
    db.add(
        Review(
            source="HUMAN_VERIFIED",
            run_id=db.info["run"],
            user_id=db.info["user"],
            incident_id=item.id,
            decision=payload.model_dump_json(exclude_none=True),
        )
    )
    db.commit()
    db.refresh(item)
    return _incident_dict(item)


@router.post("/api/geometry/screen")
def upload_and_screen_geometry(
    payload: dict[str, Any] = Body(...), db: Session = Depends(get_db)
):
    if payload.get("type") not in {"FeatureCollection", "Feature"}:
        raise HTTPException(
            status_code=422, detail="Expected a GeoJSON Feature or FeatureCollection."
        )
    from .gis import validate

    validate(payload)
    try:
        result = screen_geojson_curves(payload)
    except (
        KeyError,
        TypeError,
        ValueError,
        IndexError,
        AttributeError,
        OverflowError,
    ) as exc:
        raise HTTPException(
            status_code=422, detail=f"Invalid GeoJSON geometry: {exc}"
        ) from exc
    # Only render geometry. Imported feature properties do not enter map popups.
    for feature in payload.get("features", [payload]):
        feature["properties"] = {}
    db.add(
        GeometryScreen(
            source="OPEN_MAP_REFERENCE",
            run_id=db.info["run"],
            geojson=payload,
            result=result,
        )
    )
    db.commit()
    return result


@router.post("/api/risk/score")
def compute_risk_score(payload: RiskComponents):
    values = payload.model_dump()
    score = calculate_risk_score(values)
    return {
        "priority_score": score,
        "risk_band": "HIGH" if score >= 70 else "MODERATE" if score >= 40 else "LOW",
        "evidence_confidence": payload.confidence,
        "weights": RISK_WEIGHTS,
        "notice": "Screening priority index, not an accident probability. Weights require field validation.",
    }


@router.get("/api/reports/export.csv")
def export_csv(db: Session = Depends(get_db)):
    segments = db.scalars(select(Segment).order_by(desc(Segment.risk_score))).all()

    def rows():
        from io import StringIO

        output = StringIO()
        writer = csv.writer(output)
        writer.writerow(
            [
                "segment_id",
                "road",
                "km_start",
                "km_end",
                "length_km",
                "risk_score",
                "risk_level",
                "evidence_confidence",
                "source",
                "geometry_status",
                "run_id",
            ]
        )
        yield output.getvalue()
        output.seek(0)
        output.truncate(0)
        for item in segments:
            writer.writerow(
                [
                    item.id,
                    cell(item.road),
                    item.km_start,
                    item.km_end,
                    item.length_km,
                    item.risk_score,
                    item.risk_level,
                    item.confidence,
                    item.source,
                    cell(item.geometry_status),
                    item.run_id,
                ]
            )
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

    return StreamingResponse(
        rows(),
        media_type="text/csv",
        headers={
            "Content-Disposition": "attachment; filename=civiq-guard-segments.csv"
        },
    )


@router.get("/api/reports/summary")
def report_summary(db: Session = Depends(get_db)):
    summary = overview(db)
    events_by_type = db.execute(
        select(RoadEvent.event_type, func.count(RoadEvent.id)).group_by(
            RoadEvent.event_type
        )
    ).all()
    return {
        "overview": summary,
        "event_distribution": [
            {"event_type": name, "count": count} for name, count in events_by_type
        ],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "note": "This report reflects currently stored prototype data. Demo fixtures are not field observations.",
    }
