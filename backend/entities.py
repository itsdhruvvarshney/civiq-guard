from datetime import datetime, timezone
from typing import Literal

from sqlalchemy import JSON, Enum, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base

Source = Literal[
    "RESEARCH_REFERENCE",
    "SIMULATED_TELEMETRY",
    "LIVE_HARDWARE",
    "VIDEO_INFERENCE",
    "HUMAN_VERIFIED",
    "OPEN_MAP_REFERENCE",
]
SIM = "SIMULATED_TELEMETRY"


def utcnow():
    return datetime.now(timezone.utc)


class Record:
    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class SimulationRun(Record, Base):
    __tablename__ = "runs"
    seed: Mapped[int]
    version: Mapped[int] = mapped_column(default=1)
    source: Mapped[str] = mapped_column(default=SIM)


class SystemSetting(Base):
    __tablename__ = "settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    active_run: Mapped[int] = mapped_column(ForeignKey("runs.id"))
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)


class User(Record, Base):
    __tablename__ = "users"
    name: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[str] = mapped_column(default="Administrator")
    display_name: Mapped[str | None]


class SessionToken(Record, Base):
    __tablename__ = "sessions"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    digest: Mapped[str] = mapped_column(unique=True)
    expires: Mapped[int]


class ResearchReference(Record, Base):
    __tablename__ = "research"
    title: Mapped[str] = mapped_column(unique=True)
    publisher: Mapped[str]
    year: Mapped[int | None]
    url: Mapped[str]
    section: Mapped[str]
    statistics: Mapped[dict] = mapped_column(JSON)
    interpretation: Mapped[str]
    limitations: Mapped[str]
    source: Mapped[str] = mapped_column(default="RESEARCH_REFERENCE")


class Scoped:
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id"), index=True)
    source: Mapped[str] = mapped_column(
        Enum(
            *Source.__args__,
            native_enum=False,
            create_constraint=True,
            validate_strings=True,
        ),
        default=SIM,
    )
    recorded_at: Mapped[datetime] = mapped_column(default=utcnow)
    modified_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)
