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
    decision: Literal["CONFIRMED", "DISMISSED", "FLAGGED", "ASSIGNED"]
    notes: str | None = Field(default=None, max_length=1000)
    assignee: str | None = Field(default=None, max_length=80)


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
    if payload.decision != "ASSIGNED":
        row.state = payload.decision.title()
        row.verified = payload.decision == "CONFIRMED"
    if payload.assignee is not None:
        row.assignee = payload.assignee.strip() or None
    row.reviewer_id = db.info["user"]
    db.add(
        Review(
            source="HUMAN_VERIFIED",
            run_id=db.info["run"],
            user_id=row.reviewer_id,
            event_id=row.id,
            decision=payload.decision,
            notes=payload.notes,
        )
    )
    if (
        row.segment_id
        and row.event_type in {"Possible conflict", "POTENTIAL CONFLICT CANDIDATE"}
        and payload.decision != "ASSIGNED"
    ):
        from .assessments import recalculate

        recalculate(db, db.get(Segment, row.segment_id))
    db.commit()
    return row


ProposalCategory = Literal[
    "Speed management",
    "Road markings",
    "Delineation and visibility",
    "Lighting assessment",
    "Vegetation and obstructions",
    "Traffic calming feasibility",
    "Curve warning and survey",
    "Vulnerable road-user protection",
]


class Proposal(InterventionUpdate):
    segment_id: str
    category: ProposalCategory = "Speed management"
    reason: str | None = Field(default=None, min_length=5, max_length=500)
    quantity: int = Field(ge=1, le=10000, strict=True)
    unit_cost_inr: float = Field(ge=0, le=100000000, allow_inf_nan=False)
    status: Literal["PROPOSED"] = "PROPOSED"


@router.post("/interventions")
def propose(payload: Proposal, db: Session = Depends(get_db)):
    segment = db.get(Segment, payload.segment_id)
    if not segment:
        raise HTTPException(404, "Segment not found.")
    if db.scalar(
        select(Intervention.id).filter_by(
            segment_id=segment.id, category=payload.category
        )
    ):
        raise HTTPException(
            409, "This segment already has a proposal in that category."
        )
    plan = Intervention(
        run_id=db.info["run"],
        source="SIMULATED_TELEMETRY"
        if segment.source == "SIMULATED_TELEMETRY"
        else "HUMAN_VERIFIED",
        title="Solar speed-feedback micro-node"
        if payload.category == "Speed management"
        else payload.category,
        **payload.model_dump(exclude={"reason"}),
        basis=f"{(payload.reason or 'Operator proposal').strip()} · priority {segment.risk_score} · field review required.",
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
