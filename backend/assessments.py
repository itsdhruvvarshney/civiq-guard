"""Source-specific risk revisions from persisted evidence."""

from math import cos, hypot, radians
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .engines import screen_geojson_curves
from .entities import SIM
from .evidence import AssessmentRevision, FrameEvidence, GatewayReading
from .field import (
    Device,
    DeviceTelemetry,
    Observation,
    RiskAssessment,
    SpeedObservation,
)
from .models import RoadEvent, Segment

router = APIRouter()
WEIGHTS = {"exposure": 20, "conflicts": 25, "speed": 25, "visibility": 18, "curves": 12}


class Settings(BaseModel):
    exposure: float = Field(default=20, ge=0, le=100)
    conflicts: float = Field(default=25, ge=0, le=100)
    speed: float = Field(default=25, ge=0, le=100)
    visibility: float = Field(default=18, ge=0, le=100)
    curves: float = Field(default=12, ge=0, le=100)


def distance(location, coords):
    lat, lon = location["latitude"], location["longitude"]
    multiplier = 111320 * cos(radians(lat))
    offsets = [((x - lon) * multiplier, (y - lat) * 110540) for x, y in coords]
    distances = []
    for (x, y), (u, v) in zip(offsets, offsets[1:]):
        dx, dy = u - x, v - y
        ratio = max(0, min(1, -(x * dx + y * dy) / max(1e-10, dx * dx + dy * dy)))
        distances.append(hypot(x + ratio * dx, y + ratio * dy))
    return min(distances, default=float("inf"))


def match(location, segments):
    if (
        not location
        or location.get("accuracy_m") is None
        or location["accuracy_m"] > 30
    ):
        return None
    nearest = sorted((distance(location, s.coordinates), s.id) for s in segments)
    if (
        nearest
        and nearest[0][0] <= 35
        and (len(nearest) == 1 or nearest[1][0] - nearest[0][0] >= 10)
    ):
        return nearest[0][1]
    return None


def recalculate(db, segment, weights=None):
    prior = db.scalar(
        select(AssessmentRevision)
        .where(AssessmentRevision.segment_id == segment.id)
        .order_by(AssessmentRevision.id.desc())
        .limit(1)
    )
    weights = weights or (prior.weights if prior else WEIGHTS)
    baseline = db.scalar(
        select(RiskAssessment).where(RiskAssessment.segment_id == segment.id)
    )
    if segment.source == SIM:
        rows = list(
            db.scalars(select(Observation).filter_by(segment_id=segment.id, source=SIM))
        )
        flags = list(
            db.scalars(
                select(RoadEvent)
                .filter_by(
                    segment_id=segment.id, source=SIM, event_type="Possible conflict"
                )
                .where(RoadEvent.state != "Dismissed")
            )
        )
        speeds = list(
            db.scalars(
                select(SpeedObservation.speed_kmh)
                .join(
                    DeviceTelemetry, SpeedObservation.telemetry_id == DeviceTelemetry.id
                )
                .join(Device, DeviceTelemetry.device_id == Device.id)
                .where(Device.segment_id == segment.id, SpeedObservation.source == SIM)
            )
        )
        exposure = [sum(o.classes.values()) for o in rows]
        night = [o.visibility for o in rows if o.light == "Night"]
        dates = [o.observed_at for o in rows]
    else:
        rows = list(db.scalars(select(FrameEvidence).filter_by(segment_id=segment.id)))
        flags = list(
            db.scalars(
                select(RoadEvent)
                .filter_by(
                    segment_id=segment.id,
                    source="VIDEO_INFERENCE",
                    event_type="POTENTIAL CONFLICT CANDIDATE",
                )
                .where(RoadEvent.state != "Dismissed")
            )
        )
        live = list(
            db.scalars(
                select(GatewayReading)
                .join(Device)
                .where(
                    Device.segment_id == segment.id,
                    GatewayReading.source == "LIVE_HARDWARE",
                )
            )
        )
        speeds = [
            r.readings["radar_speed_kmh"]
            for r in live
            if r.readings.get("radar_speed_kmh") is not None
        ]
        exposure = [
            r.metrics.get("roi_occupancy", 0) for r in rows if "ByteTrack" in r.engine
        ]
        night = [
            r.metrics["visibility"]
            for r in rows
            if (r.timestamp.hour + 5 + (r.timestamp.minute >= 30)) % 24
            not in range(6, 18)
        ]
        dates = [r.timestamp for r in rows] + [r.timestamp for r in live]
    curves = (
        baseline.curve_screen
        if baseline
        else screen_geojson_curves(
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": segment.coordinates},
            }
        )
    )
    count = len(rows)
    dimensions = {
        "exposure": min(100, round(mean(exposure) * 3, 1)) if exposure else None,
        "conflicts": min(100, len(flags) * 20)
        if (exposure or (count and segment.source == SIM))
        else None,
        "speed": round(
            100 * sum(s > segment.threshold for s in speeds) / len(speeds), 1
        )
        if speeds
        else None,
        "visibility": round(100 - mean(night), 1) if night else None,
        "curves": (90 if curves.get("candidate_count") else 15)
        if curves.get("processed_triplets")
        else None,
    }
    available = sum(
        weights[key] for key, value in dimensions.items() if value is not None
    )
    capacity = sum(weights.values())
    score = (
        round(
            sum(weights[k] * v for k, v in dimensions.items() if v is not None)
            / available,
            2,
        )
        if available
        else None
    )
    coverage = round(100 * available / capacity, 1)
    confidence = round(
        coverage * min(1, 0.25 + count * 0.055 + min(len(speeds), 100) * 0.002), 1
    )
    band = (
        "UNASSESSED"
        if score is None
        else "CRITICAL"
        if score >= 85 and confidence >= 60
        else "HIGH"
        if score >= 70
        else "MODERATE"
        if score >= 40
        else "LOW"
    )
    source = (
        SIM
        if segment.source == SIM
        else (
            "VIDEO_INFERENCE"
            if rows
            else "LIVE_HARDWARE"
            if speeds
            else "OPEN_MAP_REFERENCE"
        )
    )
    row = AssessmentRevision(
        run_id=segment.run_id,
        source=source,
        segment_id=segment.id,
        dimensions=dimensions,
        weights=weights,
        score=score,
        priority=band,
        confidence=confidence,
        coverage=coverage,
        evidence_count=count + len(speeds),
        latest_evidence=max(dates, default=None),
    )
    db.add(row)
    segment.risk_score, segment.risk_level, segment.confidence = (
        score or 0,
        band,
        confidence,
    )
    return row


@router.post("/risk/{segment_id}/reassess")
def reassess(segment_id: str, payload: Settings, db: Session = Depends(get_db)):
    segment = db.get(Segment, segment_id)
    if not segment:
        raise HTTPException(404, "Segment unavailable in this run.")
    weights = payload.model_dump()
    if not sum(weights.values()):
        raise HTTPException(422, "At least one weight must be positive.")
    row = recalculate(db, segment, weights)
    db.commit()
    return row


@router.patch("/risk/{segment_id}/threshold")
def threshold(segment_id: str, value: int, db: Session = Depends(get_db)):
    segment = db.get(Segment, segment_id)
    if not segment:
        raise HTTPException(404, "Segment unavailable in this run.")
    if not 10 <= value <= 150:
        raise HTTPException(422, "Screening threshold must be between 10 and 150 km/h.")
    segment.threshold = value
    for device in db.scalars(select(Device).filter_by(segment_id=segment.id)):
        device.threshold = value
    recalculate(db, segment)
    db.commit()
    return {"threshold": value}
