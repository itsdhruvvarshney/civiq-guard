from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import DEMO, get_db
from .entities import SIM
from .field import Device, Vehicle
from .hosting import HOSTED
from .models import Segment

router = APIRouter()


class FleetInput(BaseModel):
    code: str = Field(pattern=r"^[A-Za-z0-9_.-]{2,40}$")
    kind: Literal["Government bus", "Police patrol"]
    camera: str | None = Field(default=None, max_length=80)
    status: Literal["Active", "Maintenance", "Retired"] = "Active"
    corridor: str = Field(min_length=1, max_length=100)


class DeviceInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    code: str = Field(pattern=r"^[A-Za-z0-9_.-]{2,48}$")
    segment_id: str
    mode: Literal["Survey", "Feedback"]
    model: str = Field(default="HLK-LD2415H", min_length=2, max_length=80)
    firmware: str | None = Field(default=None, max_length=64)
    connection: Literal["Simulator", "UART", "RS485", "ESP32"]
    installation: Literal["Survey", "Installed", "Maintenance"]
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    battery_wh: float = Field(default=212, gt=0, le=50000)
    battery_ah: float = Field(default=17, gt=0, le=1000)
    load_w: float = Field(default=8, gt=0, le=1000)
    panel_w: float = Field(default=30, ge=0, le=2000)


@router.post("/fleet")
@router.put("/fleet/{row_id}")
def fleet(
    payload: FleetInput, row_id: int | None = None, db: Session = Depends(get_db)
):
    if not db.scalar(
        select(Segment.id).where(Segment.corridor == payload.corridor).limit(1)
    ):
        raise HTTPException(422, "Select an existing corridor.")
    row = (
        db.get(Vehicle, row_id)
        if row_id is not None
        else Vehicle(run_id=db.info["run"])
    )
    if not row:
        raise HTTPException(404, "Vehicle unavailable in this run.")
    for key, value in payload.model_dump().items():
        setattr(row, key, value)
    if row_id is None:
        simulated = DEMO or not db.scalar(
            select(Segment.id)
            .filter_by(corridor=payload.corridor, source="OPEN_MAP_REFERENCE")
            .limit(1)
        )
        row.source = SIM if simulated else "HUMAN_VERIFIED"
    db.add(row)
    db.commit()
    return row


@router.post("/devices")
@router.put("/devices/{row_id}")
def device(
    payload: DeviceInput, row_id: int | None = None, db: Session = Depends(get_db)
):
    if HOSTED and payload.connection != "Simulator":
        raise HTTPException(503, "Physical instruments require the local workspace.")
    segment = db.get(Segment, payload.segment_id)
    if not segment:
        raise HTTPException(422, "Select a segment in this run.")
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(422, "Provide both coordinates or leave both blank.")
    if payload.connection != "Simulator" and (DEMO or segment.source == SIM):
        raise HTTPException(
            422,
            "Register physical instruments on attributed reference roads in the private workspace.",
        )
    row = (
        db.get(Device, row_id) if row_id is not None else Device(run_id=db.info["run"])
    )
    if not row:
        raise HTTPException(404, "Device unavailable in this run.")
    if row_id and (
        row.connection != payload.connection or row.segment_id != payload.segment_id
    ):
        raise HTTPException(
            409, "Register another node to change its transport or segment association."
        )
    if row_id is None:
        # Preserve the instrument ID within this run and keep the database key globally unique.
        row.threshold = segment.threshold
    values = payload.model_dump()
    if payload.latitude is None:
        values["longitude"], values["latitude"] = segment.coordinates[
            len(segment.coordinates) // 2
        ]
    for key, value in values.items():
        setattr(row, key, value)
    row.source = SIM if payload.connection == "Simulator" else "HUMAN_VERIFIED"
    db.add(row)
    db.commit()
    return row
