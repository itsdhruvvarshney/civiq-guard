from datetime import datetime, timedelta
from math import ceil
from statistics import mean, median

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .entities import SIM
from .evidence import FrameEvidence, GatewayReading
from .field import (
    Device,
    DeviceTelemetry,
    Observation,
    SpeedObservation,
    VerificationRecord,
)
from .models import RoadEvent, Segment

router = APIRouter()


def statistics(values, limit):
    values = sorted(values)
    n = len(values)
    return {
        "n": n,
        "mean": round(mean(values), 1) if n else None,
        "median": median(values) if n else None,
        "max": values[-1] if n else None,
        "p85": values[ceil(n * 0.85) - 1] if n >= 20 else None,
        "above": sum(v > limit for v in values),
        "bins": [sum(lo <= v < lo + 20 for v in values) for lo in range(0, 120, 20)]
        + [sum(v >= 120 for v in values)],
    }


def compare(db, segment, before_start, boundary, after_end):
    devices = list(db.scalars(select(Device).filter_by(segment_id=segment.id)))
    source = SIM if segment.source == SIM else "LIVE_HARDWARE"
    result = []
    for start, end in [(before_start, boundary), (boundary, after_end)]:
        if source == SIM:
            values = list(
                db.scalars(
                    select(SpeedObservation.speed_kmh)
                    .join(
                        DeviceTelemetry,
                        SpeedObservation.telemetry_id == DeviceTelemetry.id,
                    )
                    .join(Device, DeviceTelemetry.device_id == Device.id)
                    .where(
                        Device.segment_id == segment.id,
                        SpeedObservation.source == SIM,
                        DeviceTelemetry.observed_at >= start,
                        DeviceTelemetry.observed_at < end,
                    )
                )
            )
            passes = list(
                db.scalars(
                    select(Observation)
                    .filter_by(segment_id=segment.id, source=SIM)
                    .where(
                        Observation.observed_at >= start, Observation.observed_at < end
                    )
                )
            )
            night = [p.visibility for p in passes if p.light == "Night"]
        else:
            packets = list(
                db.scalars(
                    select(GatewayReading).where(
                        GatewayReading.device_id.in_([d.id for d in devices]),
                        GatewayReading.source == source,
                        GatewayReading.timestamp >= start,
                        GatewayReading.timestamp < end,
                    )
                )
            )
            values = [
                p.readings["radar_speed_kmh"]
                for p in packets
                if "radar_speed_kmh" in p.readings
            ]
            passes = list(
                db.scalars(
                    select(FrameEvidence)
                    .filter_by(segment_id=segment.id)
                    .where(
                        FrameEvidence.timestamp >= start, FrameEvidence.timestamp < end
                    )
                )
            )
            night = [
                p.metrics["visibility"]
                for p in passes
                if not 6 <= (p.timestamp + timedelta(hours=5, minutes=30)).hour < 18
            ]
        events = list(
            db.scalars(
                select(RoadEvent)
                .filter_by(segment_id=segment.id)
                .where(
                    RoadEvent.source == (SIM if source == SIM else "VIDEO_INFERENCE"),
                    RoadEvent.observed_at >= start,
                    RoadEvent.observed_at < end,
                    RoadEvent.event_type.in_(
                        ["Possible conflict", "POTENTIAL CONFLICT CANDIDATE"]
                    ),
                )
            )
        )
        denominator = (
            len(passes) if source == SIM else len({p.audit_id for p in passes})
        )
        result.append(
            {
                **statistics(values, segment.threshold),
                "passes": denominator,
                "flags": len(events),
                "visibility": round(mean(night), 1) if night else None,
                "night_samples": len(night),
            }
        )
    a, b = result
    missing = [
        name for name in ("p85", "visibility") if a[name] is None or b[name] is None
    ]
    confidence = (
        "Limited"
        if min(a["n"], b["n"]) < 20 or min(a["passes"], b["passes"]) < 3
        else "Descriptive"
    )
    return {
        "before": a,
        "after": b,
        "source": source,
        "sources": {
            "radar": source,
            "audit": SIM if source == SIM else "VIDEO_INFERENCE",
        },
        "confidence": confidence,
        "missing": missing,
        "threshold": segment.threshold,
        "notice": "Period comparison describes the selected samples. A field treatment effect requires matched conditions and independent validation.",
    }


class Periods(BaseModel):
    before_start: datetime
    boundary: datetime
    after_end: datetime


@router.post("/impact/{segment_id}/compare")
def comparison(segment_id: str, payload: Periods, db: Session = Depends(get_db)):
    segment = db.get(Segment, segment_id)
    if not segment:
        raise HTTPException(404, "Segment unavailable.")
    dates = [payload.before_start, payload.boundary, payload.after_end]
    if any(d.tzinfo for d in dates) or not dates[0] < dates[1] < dates[2]:
        raise HTTPException(422, "Enter increasing local reporting period boundaries.")
    return compare(db, segment, *dates)


def record_completion(db, plan):
    segment = db.get(Segment, plan.segment_id)
    device = db.scalar(select(Device).filter_by(segment_id=plan.segment_id).limit(1))
    boundary = plan.completed_at
    start, end = boundary - timedelta(days=7), boundary + timedelta(days=7)
    result = compare(db, segment, start, boundary, end)
    plan.completed_result = {
        **result,
        "before_start": start.isoformat(),
        "boundary": boundary.isoformat(),
        "after_end": end.isoformat(),
    }
    if not device or db.scalar(
        select(VerificationRecord.id).filter_by(intervention_id=plan.id)
    ):
        return
    db.add(
        VerificationRecord(
            run_id=plan.run_id,
            source=result["source"],
            intervention_id=plan.id,
            device_id=device.id,
            before=result["before"],
            after=result["after"],
        )
    )
