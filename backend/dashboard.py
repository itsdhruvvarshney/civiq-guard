"""One read transaction for all operational views and analytics."""

from pydantic import ConfigDict, create_model
from sqlalchemy import select

from .engines import RISK_WEIGHTS
from .entities import ResearchReference, SimulationRun, Source
from .evidence import AssessmentRevision, FrameEvidence, GatewayReading, GPSPoint
from .field import (
    DetectionEvent,
    Device,
    DeviceTelemetry,
    EvidenceAsset,
    GeometryScreen,
    HardwareSample,
    Observation,
    ProcessingJob,
    Review,
    RiskAssessment,
    SolarTelemetry,
    SpeedObservation,
    Vehicle,
    VerificationRecord,
)
from .models import Audit, Incident, Intervention, RoadEvent, Segment

COLLECTIONS = {
    "assessment_history": AssessmentRevision,
    "frames": FrameEvidence,
    "gps_points": GPSPoint,
    "gateway_readings": GatewayReading,
    "hardware": HardwareSample,
    "screens": GeometryScreen,
    "runs": SimulationRun,
    "references": ResearchReference,
    "vehicles": Vehicle,
    "observations": Observation,
    "risks": RiskAssessment,
    "devices": Device,
    "telemetry": DeviceTelemetry,
    "solar": SolarTelemetry,
    "speeds": SpeedObservation,
    "verification": VerificationRecord,
    "events": RoadEvent,
    "incidents": Incident,
    "plans": Intervention,
    "jobs": ProcessingJob,
    "assets": EvidenceAsset,
    "reviews": Review,
    "detections": DetectionEvent,
    "segments": Segment,
    "audits": Audit,
}


def contract(model):
    fields = {}
    for column in model.__table__.columns:
        if column.name in {"stored_filename", "gps_file", "disk_name", "raw"}:
            continue
        kind = Source if column.name == "source" else column.type.python_type
        if column.name == "tracks":
            kind = list[dict]
        if column.name == "coordinates":
            kind = list[tuple[float, float]]
        if column.nullable:
            kind = kind | None
        fields[column.name] = (kind, ...)
    return create_model(
        model.__name__ + "View", __config__=ConfigDict(from_attributes=True), **fields
    )


Snapshot = create_model(
    "Snapshot",
    active=(int, ...),
    weights=(dict[str, float], ...),
    health=(dict, ...),
    **{key: (list[contract(model)], ...) for key, model in COLLECTIONS.items()},
)


def snapshot(db, health) -> Snapshot:
    result = {"active": db.info["run"], "weights": RISK_WEIGHTS, "health": health}
    for key, model in COLLECTIONS.items():
        order = Segment.risk_score.desc() if model is Segment else model.id.desc()
        statement = select(model).order_by(order)
        if model in (FrameEvidence, GatewayReading, GPSPoint):
            statement = statement.limit(500)
        if model is HardwareSample:
            statement = statement.limit(20)
        rows = db.scalars(statement)
        result[key] = list(rows)
    view = Snapshot.model_validate(result)
    if db.info.get("role") == "Viewer":
        for incident in view.incidents:
            incident.contact = None
    return view
