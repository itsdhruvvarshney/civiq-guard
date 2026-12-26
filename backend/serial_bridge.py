"""Optional read-only ESP32 bridge for decoded speed and energy packets."""

import logging
import os
from datetime import datetime, timezone
from importlib.util import find_spec
from threading import Event, Lock, Thread
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import text
from sqlalchemy.orm import Session

from .database import DEMO, SessionLocal, get_db
from .device_runtime import HiLinkASCII, Packet, event, persist_live
from .entities import SystemSetting
from .field import Device, HardwareSample

router = APIRouter()
log = logging.getLogger(__name__)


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
    if DEMO:
        raise HTTPException(403, "Physical capture is disabled in jury mode.")
    if monitor.running():
        raise HTTPException(
            409, "Disconnect the active serial monitor before manual capture."
        )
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


def physical_device(db, device_id):
    device = db.get(Device, device_id)
    if DEMO or not device or device.connection == "Simulator":
        raise HTTPException(404, "Select a physical device in the private workspace.")
    return device


def transport_issue(device):
    issue = diagnostic()
    if issue:
        return issue
    if device.connection != "ESP32" and (
        device.model != "HLK-LD2415H"
        or os.getenv("CIVIQ_SERIAL_BAUD") != "9600"
        or os.getenv("CIVIQ_RADAR_UNITS") != "km/h"
        or os.getenv("CIVIQ_SERIAL_INTERFACE", "UART") != device.connection
    ):
        return "Confirm HLK-LD2415H ASCII mode, matching UART/RS485, 9600 baud and km/h output."
    return ""


def serial_stream():
    import serial

    return serial.Serial(
        os.environ["CIVIQ_SERIAL_PORT"].strip(),
        int(os.getenv("CIVIQ_SERIAL_BAUD", "115200")),
        timeout=1,
    )


def decode(device, raw):
    if not raw.endswith(b"\n"):
        raise ValueError("Incomplete or oversized serial frame.")
    if device.connection == "ESP32":
        return Packet.model_validate_json(raw)
    return HiLinkASCII().decode(raw, device.code, datetime.now(timezone.utc))


@router.post("/gateway/devices/{device_id}/read")
def capture_device(device_id: int, db: Session = Depends(get_db)):
    device = physical_device(db, device_id)
    if monitor.running():
        raise HTTPException(
            409, "Disconnect the serial monitor before taking a manual sample."
        )
    if issue := transport_issue(device):
        raise HTTPException(409, issue)
    raw = b""
    try:
        with serial_stream() as stream:
            raw = stream.read_until(b"\n", 2048)
        packet = decode(device, raw)
    except (OSError, ValueError, ImportError) as exc:
        raise HTTPException(
            422, f"Serial capture failed. Raw hex: {raw[:96].hex(' ') or 'No bytes'}"
        ) from exc
    result = persist_live(db, device, packet, raw[:256].hex(" "))
    db.commit()
    return {"id": result.id, "reading": result.readings, "raw_hex": result.raw}


class SerialMonitor:
    """One optional local serial port. Persist readings, keep transport status in process."""

    def __init__(self):
        self.lock = Lock()
        self.halt = Event()
        self.worker = None
        self.device_id = None
        self.status = "Disconnected"
        self.detail = ""
        self.raw_hex = ""

    def running(self):
        return self.worker is not None and self.worker.is_alive()

    def start(self, device):
        with self.lock:
            if self.running():
                raise HTTPException(409, "Disconnect the active serial monitor first.")
            self.halt.clear()
            self.device_id = device.id
            self.detail = self.raw_hex = ""
            self.status = "Opening port"
            self.worker = Thread(
                target=self.poll, args=(device.id, device.run_id), daemon=True
            )
            self.worker.start()

    def stop(self):
        self.halt.set()

    def join(self):
        if self.worker:
            self.worker.join(timeout=3)

    def poll(self, device_id, run_id):
        try:
            with serial_stream() as stream:
                self.status = "Waiting for equipment"
                while not self.halt.is_set():
                    raw = stream.read_until(b"\n", 2048)
                    if raw:
                        self.raw_hex = raw[:96].hex(" ")
                    with SessionLocal.begin() as db:
                        if raw:
                            db.execute(text("BEGIN IMMEDIATE"))
                        if db.get(SystemSetting, 1).active_run != run_id:
                            break
                        if not raw:
                            continue
                        device = db.get(Device, device_id)
                        try:
                            packet = decode(device, raw)
                            persist_live(db, device, packet, raw[:256].hex(" "))
                        except (ValueError, HTTPException) as exc:
                            self.detail = (
                                str(exc.detail)
                                if isinstance(exc, HTTPException)
                                else "Invalid serial packet."
                            )
                            continue
                    self.detail = ""
                    self.status = "Receiving valid packets"
            self.status = "Disconnected"
        except (OSError, ImportError) as exc:
            self.status, self.detail = "Connection failed", str(exc)
        except Exception:
            log.exception("Serial monitor could not persist readings")
            self.status, self.detail = (
                "Connection failed",
                "Serial monitor stopped. Check backend logs.",
            )
        finally:
            self.halt.set()


monitor = SerialMonitor()


@router.get("/gateway/devices/{device_id}/connection")
def connection(device_id: int, db: Session = Depends(get_db)):
    device = physical_device(db, device_id)
    return {
        "state": monitor.status if monitor.device_id == device_id else "Disconnected",
        "detail": monitor.detail if monitor.device_id == device_id else "",
        "raw_hex": monitor.raw_hex if monitor.device_id == device_id else "",
        "configuration_issue": transport_issue(device),
    }


class ConnectionAction(BaseModel):
    action: Literal["Connect", "Disconnect"]


@router.post("/gateway/devices/{device_id}/connection")
def change_connection(
    device_id: int, payload: ConnectionAction, db: Session = Depends(get_db)
):
    device = physical_device(db, device_id)
    if payload.action == "Disconnect":
        if monitor.device_id == device_id:
            monitor.stop()
            event(
                db,
                device,
                "HUMAN_VERIFIED",
                "Serial monitor disconnected",
                "Operator stopped local serial monitoring",
                datetime.now(timezone.utc),
            )
            db.commit()
    else:
        if issue := transport_issue(device):
            raise HTTPException(409, issue)
        monitor.start(device)
    return connection(device_id, db)
