from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base
from .entities import Scoped, utcnow


class Segment(Scoped, Base):
    __tablename__ = "segments"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    coordinates: Mapped[list] = mapped_column(JSON)
    road: Mapped[str] = mapped_column(String(120), default="Demo rural corridor")
    corridor: Mapped[str] = mapped_column(default="Demonstration corridor")
    category: Mapped[str] = mapped_column(default="Rural connector")
    threshold: Mapped[int] = mapped_column(default=50)
    km_start: Mapped[float] = mapped_column(Float)
    km_end: Mapped[float] = mapped_column(Float)
    length_km: Mapped[float] = mapped_column(Float)
    risk_score: Mapped[float] = mapped_column(Float)
    risk_level: Mapped[str] = mapped_column(String(24))
    confidence: Mapped[float] = mapped_column(Float)
    factors_json: Mapped[str] = mapped_column(Text, default="[]")
    geometry_status: Mapped[str] = mapped_column(
        String(100), default="Illustrative geometry — field survey required"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    events: Mapped[list["RoadEvent"]] = relationship(back_populates="segment")
    interventions: Mapped[list["Intervention"]] = relationship(back_populates="segment")


class Audit(Scoped, Base):
    __tablename__ = "audits"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id"))
    name: Mapped[str | None]
    corridor: Mapped[str | None]
    captured_at: Mapped[datetime | None]
    sample_fps: Mapped[int] = mapped_column(default=5)
    visibility_cutoff: Mapped[int] = mapped_column(default=55)
    gps_file: Mapped[str | None]
    retention_days: Mapped[int] = mapped_column(default=30)
    redact: Mapped[bool] = mapped_column(default=True)
    original_filename: Mapped[str] = mapped_column(String(255))
    stored_filename: Mapped[str] = mapped_column(String(255), unique=True)
    status: Mapped[str] = mapped_column(String(32), default="UPLOADED")
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)


class RoadEvent(Scoped, Base):
    __tablename__ = "road_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    segment_id: Mapped[str | None] = mapped_column(
        ForeignKey("segments.id"), nullable=True
    )
    observation_id: Mapped[int | None] = mapped_column(ForeignKey("observations.id"))
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    state: Mapped[str] = mapped_column(default="Pending")
    assignee: Mapped[str | None]
    event_type: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    observed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    segment: Mapped[Segment | None] = relationship(back_populates="events")


class Intervention(Scoped, Base):
    __tablename__ = "interventions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    segment_id: Mapped[str] = mapped_column(ForeignKey("segments.id"))
    title: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(80))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit_cost_inr: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(40), default="PROPOSED")
    assignee: Mapped[str | None]
    completion_notes: Mapped[str | None]
    completed_at: Mapped[datetime | None]
    completed_result: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    basis: Mapped[str] = mapped_column(
        Text, default="Planning estimate only; field verification required"
    )
    segment: Mapped[Segment] = relationship(back_populates="interventions")


class Incident(Scoped, Base):
    __tablename__ = "incidents"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    incident_type: Mapped[str] = mapped_column(String(100))
    segment_id: Mapped[str | None] = mapped_column(
        ForeignKey("segments.id"), nullable=True
    )
    severity: Mapped[str] = mapped_column(String(30), default="MEDIUM")
    status: Mapped[str] = mapped_column(String(40), default="PENDING REVIEW")
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    contact: Mapped[str | None]
    resolution: Mapped[str | None]
    location_label: Mapped[str] = mapped_column(
        String(180), default="Location not verified"
    )
    details: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
