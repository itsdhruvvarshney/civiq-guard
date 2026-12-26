from datetime import datetime

from sqlalchemy import JSON, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base
from .entities import Record, Scoped


class GPSPoint(Scoped, Record, Base):
    __tablename__ = "gps_points"
    audit_id: Mapped[int] = mapped_column(ForeignKey("audits.id"), index=True)
    timestamp: Mapped[datetime]
    latitude: Mapped[float]
    longitude: Mapped[float]
    accuracy: Mapped[float | None]
    speed: Mapped[float | None]


class FrameEvidence(Scoped, Record, Base):
    __tablename__ = "frame_evidence"
    audit_id: Mapped[int] = mapped_column(ForeignKey("audits.id"), index=True)
    segment_id: Mapped[str | None] = mapped_column(
        ForeignKey("segments.id"), index=True
    )
    timestamp: Mapped[datetime]
    offset_seconds: Mapped[float]
    metrics: Mapped[dict] = mapped_column(JSON)
    positioning: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    tracks: Mapped[list] = mapped_column(JSON)
    engine: Mapped[str]
    confidence: Mapped[float]
    finding: Mapped[str]
    disk_name: Mapped[str | None]


class AssessmentRevision(Scoped, Record, Base):
    __tablename__ = "assessment_history"
    segment_id: Mapped[str] = mapped_column(ForeignKey("segments.id"), index=True)
    dimensions: Mapped[dict] = mapped_column(JSON)
    weights: Mapped[dict] = mapped_column(JSON)
    score: Mapped[float | None]
    priority: Mapped[str]
    coverage: Mapped[float]
    confidence: Mapped[float]
    latest_evidence: Mapped[datetime | None]
    evidence_count: Mapped[int]


class GatewayReading(Scoped, Record, Base):
    __tablename__ = "gateway_readings"
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id"), index=True)
    timestamp: Mapped[datetime]
    readings: Mapped[dict] = mapped_column(JSON)
    warning_state: Mapped[str]
    raw: Mapped[str | None]
