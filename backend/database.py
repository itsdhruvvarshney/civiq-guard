import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker, with_loader_criteria

ROOT = Path(__file__).resolve().parents[1]
DEMO = os.getenv("CIVIQ_JURY_DEMO") == "1"
BASE_DATA = Path(os.getenv("CIVIQ_DATA_DIR", ROOT / "data")).resolve()
DATA_DIR = BASE_DATA / "jury" if DEMO else BASE_DATA
DATA_DIR.mkdir(parents=True, exist_ok=True)
engine = create_engine(
    f"sqlite:///{DATA_DIR.as_posix()}/guard_v1.db",
    connect_args={"check_same_thread": False, "timeout": 30},
)


@event.listens_for(engine, "connect")
def configure(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA journal_mode=WAL")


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
