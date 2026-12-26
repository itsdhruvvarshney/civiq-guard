"""Optional read-only ESP32 bridge for decoded speed and energy packets."""

import os
from importlib.util import find_spec
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy.orm import Session

from .database import get_db
from .field import HardwareSample

router = APIRouter()


class Frame(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    device: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,48}$")
    model: Literal["HLK-LD2415H"]
    speed_kmh: float = Field(ge=0, le=350, allow_inf_nan=False)
    watts: float = Field(ge=0, le=500, allow_inf_nan=False)
    battery_pct: float = Field(ge=0, le=100, allow_inf_nan=False)


def diagnostic():
    port = os.getenv("CIVIQ_SERIAL_PORT", "").strip()
    baud = os.getenv("CIVIQ_SERIAL_BAUD", "115200")
    interface = os.getenv("CIVIQ_SERIAL_INTERFACE", "UART")
    if not port:
        return "No serial port configured. Inspect simulated node histories offline."
    if interface not in ("UART", "RS485") or baud not in {
        "9600",
        "19200",
        "38400",
        "57600",
        "115200",
        "230400",
    }:
        return "Check serial interface and baud rate."
    if find_spec("serial") is None:
        return "Install optional pyserial and restart to sample the gateway."
    return ""


def read_frame(stream):
    line = stream.read_until(b"\n", 512)
    if not line.endswith(b"\n"):
        raise ValueError("Incomplete line")
    return Frame.model_validate_json(line)


@router.post("/gateway/sample")
def sample(db: Session = Depends(get_db)):
    issue = diagnostic()
    if issue:
        raise HTTPException(409, issue)
    try:
        import serial

        with serial.Serial(
            os.environ["CIVIQ_SERIAL_PORT"].strip(),
            int(os.getenv("CIVIQ_SERIAL_BAUD", "115200")),
            timeout=2,
        ) as stream:
            frame = read_frame(stream)
    except (OSError, ValueError, ValidationError, ImportError, AttributeError) as exc:
        raise HTTPException(
            422, "No valid bridge frame. Check cabling, port, baud and gateway format."
        ) from exc
    sample = HardwareSample(
        source="LIVE_HARDWARE",
        interface=os.getenv("CIVIQ_SERIAL_INTERFACE", "UART"),
        **frame.model_dump(),
    )
    db.add(sample)
    db.commit()
    return sample
