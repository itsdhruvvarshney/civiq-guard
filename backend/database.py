import os
from pathlib import Path

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker, with_loader_criteria

from .hosting import DATABASE_URL, HOSTED

ROOT = Path(__file__).resolve().parents[1]
DEMO = os.getenv("CIVIQ_JURY_DEMO") == "1"
BASE_DATA = Path(os.getenv("CIVIQ_DATA_DIR", ROOT / "data")).resolve()
DATA_DIR = BASE_DATA / "jury" if DEMO else BASE_DATA
if HOSTED:
    try:
        url = make_url(DATABASE_URL)
    except ArgumentError:
        raise RuntimeError("Configure a valid hosted PostgreSQL URL.") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise RuntimeError("Hosted persistence requires a PostgreSQL connection URL.")
    if url.query.get("sslmode") != "verify-full":
        raise RuntimeError(
            "Set sslmode=verify-full in the hosted PostgreSQL connection URL."
        )
    engine = create_engine(
        url.set(drivername="postgresql+psycopg"),
        pool_pre_ping=True,
        pool_size=3,
        max_overflow=2,
        connect_args={"connect_timeout": 10, "options": "-c timezone=UTC"},
    )
else:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        f"sqlite:///{DATA_DIR.as_posix()}/guard_v1.db",
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def configure(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA journal_mode=WAL")


def guard_transaction(target, *, write=True):
    """Keep scope switches and writes atomic on either supported database."""
    if engine.dialect.name == "postgresql":
        statement = (
            "SELECT pg_advisory_xact_lock(41910068)"
            if write
            else "SELECT pg_advisory_xact_lock_shared(41910068)"
        )
    else:
        statement = "BEGIN IMMEDIATE" if write else "BEGIN"
    target.execute(text(statement))


class Base(DeclarativeBase):
    pass


class LocalSession(Session):
    """Bind each request to a single snapshot, including legacy list endpoints."""


@event.listens_for(LocalSession, "do_orm_execute")
def isolate_runs(state):
    from .models import Scoped

    run = state.session.info.get("run")
    if run and state.is_select:
        state.statement = state.statement.options(
            with_loader_criteria(
                Scoped, lambda row: row.run_id == run, include_aliases=True
            )
        )


SessionLocal = sessionmaker(bind=engine, class_=LocalSession, expire_on_commit=False)


def get_db():
    with SessionLocal() as db:
        yield db
