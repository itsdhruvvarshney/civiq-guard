from secrets import randbelow
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .entities import SimulationRun, SystemSetting
from .field import Review
from .models import Intervention, RoadEvent, Segment
from .schemas import InterventionUpdate
from .simulation import DEFAULT_SEED, generate

router = APIRouter()


class Scenario(BaseModel):
    seed: int | None = Field(default=None, ge=0, le=2147483647, strict=True)


class Decision(BaseModel):
    decision: Literal["CONFIRMED", "DISMISSED"]


@router.post("/simulations")
def create(payload: Scenario, db: Session = Depends(get_db)):
    run = generate(db, payload.seed if payload.seed is not None else randbelow(2**31))
    db.commit()
    return run


@router.post("/simulations/reset")
def reset(db: Session = Depends(get_db)):
    run = generate(db, DEFAULT_SEED)
    db.commit()
    return run


@router.post("/simulations/{run_id}/activate")
def activate(run_id: int, db: Session = Depends(get_db)):
    run = db.get(SimulationRun, run_id)
    if not run:
        raise HTTPException(404, "Scenario not found.")
    db.get(SystemSetting, 1).active_run = run.id
    db.commit()
    return run


@router.patch("/events/{event_id}")
def review(event_id: int, payload: Decision, db: Session = Depends(get_db)):
    row = db.get(RoadEvent, event_id)
    if not row:
        raise HTTPException(404, "Event not found.")
    row.verified = payload.decision == "CONFIRMED"
    row.reviewer_id = db.info["user"]
    db.add(
        Review(
            source="HUMAN_VERIFIED",
            run_id=db.info["run"],
            user_id=row.reviewer_id,
            event_id=row.id,
            decision=payload.decision,
        )
    )
    db.commit()
    return row


class Proposal(InterventionUpdate):
    segment_id: str
    quantity: int = Field(ge=1, le=10000, strict=True)
    unit_cost_inr: float = Field(ge=0, le=100000000, allow_inf_nan=False)
    status: Literal["PROPOSED"] = "PROPOSED"


@router.post("/interventions")
def propose(payload: Proposal, db: Session = Depends(get_db)):
    segment = db.get(Segment, payload.segment_id)
    if not segment:
        raise HTTPException(404, "Segment not found.")
    if db.scalar(select(Intervention.id).where(Intervention.segment_id == segment.id)):
        raise HTTPException(409, "Edit the existing node proposal for this segment.")
    plan = Intervention(
        run_id=db.info["run"],
        title="Solar speed-feedback micro-node",
        category="Speed management",
        **payload.model_dump(),
        basis=f"Operator proposal · priority {segment.risk_score} · field review required.",
    )
    db.add(plan)
    db.flush()
    db.add(
        Review(
            source="HUMAN_VERIFIED",
            run_id=plan.run_id,
            user_id=db.info["user"],
            intervention_id=plan.id,
            decision=payload.model_dump_json(),
        )
    )
    db.commit()
    return plan
