from datetime import datetime

from sqlalchemy import JSON, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base
from .entities import Record, Scoped


class Vehicle(Scoped, Record, Base):
    __tablename__ = "vehicles"
    __table_args__ = (UniqueConstraint("run_id", "code"),)
    code: Mapped[str]
    camera: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="Active")
    corridor: Mapped[str] = mapped_column(default="Demonstration corridor")
    last_sync: Mapped[datetime | None]
    kind: Mapped[str]


class Observation(Scoped, Record, Base):
    __tablename__ = "observations"
    audit_id: Mapped[int] = mapped_column(ForeignKey("audits.id"), index=True)
    segment_id: Mapped[str] = mapped_column(ForeignKey("segments.id"), index=True)
    observed_at: Mapped[datetime] = mapped_column(index=True)
    longitude: Mapped[float]
    latitude: Mapped[float]
    light: Mapped[str]
    visibility: Mapped[int]
    classes: Mapped[dict] = mapped_column(JSON)


class DetectionEvent(Scoped, Record, Base):
    __tablename__ = "detections"
    audit_id: Mapped[int] = mapped_column(ForeignKey("audits.id"), index=True)
    observation_id: Mapped[int | None] = mapped_column(ForeignKey("observations.id"))
    category: Mapped[str]
    count: Mapped[int]


class EvidenceAsset(Scoped, Record, Base):
    __tablename__ = "assets"
    audit_id: Mapped[int] = mapped_column(ForeignKey("audits.id"), unique=True)
    kind: Mapped[str]
    size_bytes: Mapped[int | None]


class ProcessingJob(Scoped, Record, Base):
    __tablename__ = "jobs"
    audit_id: Mapped[int] = mapped_column(ForeignKey("audits.id"), index=True)
    progress: Mapped[int] = mapped_column(default=0)
    engine: Mapped[str]
    status: Mapped[str]
    detail: Mapped[str] = mapped_column(default="")


class RiskAssessment(Scoped, Record, Base):
    __tablename__ = "risks"
    segment_id: Mapped[str] = mapped_column(ForeignKey("segments.id"), unique=True)
    inputs: Mapped[dict] = mapped_column(JSON)
    score: Mapped[float]
    confidence: Mapped[int]
    passes: Mapped[int]
    curve_screen: Mapped[dict] = mapped_column(JSON)


class Device(Scoped, Record, Base):
    __tablename__ = "devices"
    code: Mapped[str] = mapped_column(unique=True)
    segment_id: Mapped[str] = mapped_column(ForeignKey("segments.id"), index=True)
    model: Mapped[str]
    threshold: Mapped[int]
    mode: Mapped[str]
    name: Mapped[str | None]
    firmware: Mapped[str | None]
    connection: Mapped[str] = mapped_column(default="Simulator")
    installation: Mapped[str] = mapped_column(default="Survey")
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    state: Mapped[str] = mapped_column(default="Stopped")
    heartbeat: Mapped[datetime | None]
    tick: Mapped[int] = mapped_column(default=0)
    battery_wh: Mapped[float] = mapped_column(default=212)
    battery_ah: Mapped[float] = mapped_column(default=17)
    load_w: Mapped[float] = mapped_column(default=8)
    panel_w: Mapped[float] = mapped_column(default=30)


class DeviceTelemetry(Scoped, Record, Base):
    __tablename__ = "telemetry"
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id"), index=True)
    observed_at: Mapped[datetime]
    health: Mapped[str]
    warnings: Mapped[int]


class SolarTelemetry(Scoped, Record, Base):
    __tablename__ = "solar"
    telemetry_id: Mapped[int] = mapped_column(ForeignKey("telemetry.id"), unique=True)
    watts: Mapped[float]
    battery_pct: Mapped[float]


class SpeedObservation(Scoped, Record, Base):
    __tablename__ = "speeds"
    telemetry_id: Mapped[int] = mapped_column(ForeignKey("telemetry.id"), index=True)
    speed_kmh: Mapped[float]
    warning: Mapped[bool]


class VerificationRecord(Scoped, Record, Base):
    __tablename__ = "verifications"
    intervention_id: Mapped[int] = mapped_column(
        ForeignKey("interventions.id"), unique=True
    )
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id"))
    before: Mapped[dict] = mapped_column(JSON)
    after: Mapped[dict] = mapped_column(JSON)


class Review(Scoped, Record, Base):
    __tablename__ = "reviews"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    incident_id: Mapped[int | None] = mapped_column(ForeignKey("incidents.id"))
    event_id: Mapped[int | None] = mapped_column(ForeignKey("road_events.id"))
    intervention_id: Mapped[int | None] = mapped_column(ForeignKey("interventions.id"))
    notes: Mapped[str | None]
    decision: Mapped[str]


class GeometryScreen(Scoped, Record, Base):
    __tablename__ = "geometry_screens"
    geojson: Mapped[dict] = mapped_column(JSON)
    result: Mapped[dict] = mapped_column(JSON)


class HardwareSample(Record, Base):
    """Machine-level diagnostics. No scenario identifier or simulated segment link."""

    __tablename__ = "hardware_samples"
    source: Mapped[str]
    device: Mapped[str] = mapped_column(index=True)
    model: Mapped[str]
    interface: Mapped[str]
    speed_kmh: Mapped[float]
    watts: Mapped[float]
    battery_pct: Mapped[float]
