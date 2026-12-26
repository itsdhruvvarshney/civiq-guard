"""Normalize gateway packets and persist deterministic simulator ticks."""

import re
from datetime import datetime, timedelta, timezone
from random import Random
from typing import Literal, Protocol

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .database import DEMO, SessionLocal, get_db
from .entities import SIM, SimulationRun, SystemSetting
from .evidence import GatewayReading
from .field import Device, DeviceTelemetry, SolarTelemetry, SpeedObservation
from .gps import utc_naive
from .models import RoadEvent, Segment

router = APIRouter()
HEARTBEAT_TIMEOUT = timedelta(minutes=2)


class Packet(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    device_id: str = Field(pattern=r"^[A-Za-z0-9_.-]{2,48}$")
    timestamp: AwareDatetime
    radar_speed_kmh: float | None = Field(default=None, ge=0, le=350)
    vehicle_present: bool | None = None
    battery_voltage_v: float | None = Field(default=None, ge=0, le=80)
    battery_soc_pct: float | None = Field(default=None, ge=0, le=100)
    solar_power_w: float | None = Field(default=None, ge=0, le=2000)
    load_power_w: float | None = Field(default=None, ge=0, le=2000)
    temperature_c: float | None = Field(default=None, ge=-60, le=150)
    signal_strength_dbm: int | None = Field(default=None, ge=-140, le=0)
    uptime_seconds: int | None = Field(default=None, ge=0, le=2**53 - 1)
    firmware_version: str | None = Field(default=None, max_length=64)
    direction: Literal["Approaching", "Departing"] | None = None


class Decoder(Protocol):
    def decode(self, raw: bytes, device: str, timestamp: datetime) -> Packet: ...


class HiLinkASCII:
    """HLK-LD2415H default ASCII output, manual section 6.1/6.2, 9600 baud."""

    def decode(self, raw: bytes, device: str, timestamp: datetime) -> Packet:
        if not re.fullmatch(rb"V[+-][0-9]{3}\.[0-9]\r\n", raw):
            raise ValueError("Expected a nine-byte HLK-LD2415H ASCII velocity frame.")
        return Packet(
            device_id=device,
            timestamp=timestamp,
            vehicle_present=True,
            radar_speed_kmh=float(raw[2:7]),
            direction="Approaching" if raw[1:2] == b"+" else "Departing",
        )


def persist(db, row, packet, source, raw=None):
    when = utc_naive(packet.timestamp)
    speed = packet.radar_speed_kmh if packet.vehicle_present is not False else None
    state = (
        "Warning"
        if speed is not None and speed > row.threshold
        else "Caution"
        if speed is not None and speed >= row.threshold - 5
        else "Normal"
        if speed is not None
        else "Unavailable"
    )
    readings = packet.model_dump(mode="json", exclude_none=True)
    readings.pop("timestamp")
    readings["threshold_kmh"] = row.threshold
    if speed is None:
        readings.pop("radar_speed_kmh", None)
    result = GatewayReading(
        run_id=row.run_id,
        source=source,
        device_id=row.id,
        timestamp=when,
        warning_state=state,
        readings=readings,
        raw=raw,
    )
    db.add(result)
    row.heartbeat = when
    if packet.firmware_version:
        row.firmware = packet.firmware_version
    low = packet.battery_soc_pct is not None and packet.battery_soc_pct < 25
    if source == SIM:
        window = DeviceTelemetry(
            run_id=row.run_id,
            source=source,
            device_id=row.id,
            observed_at=when,
            health="LOW CHARGE" if low else "NOMINAL",
            warnings=int(state == "Warning"),
        )
        db.add(window)
        db.flush()
        if packet.solar_power_w is not None and packet.battery_soc_pct is not None:
            db.add(
                SolarTelemetry(
                    run_id=row.run_id,
                    source=source,
                    telemetry_id=window.id,
                    watts=packet.solar_power_w,
                    battery_pct=packet.battery_soc_pct,
                )
            )
        if speed is not None:
            db.add(
                SpeedObservation(
                    run_id=row.run_id,
                    source=source,
                    telemetry_id=window.id,
                    speed_kmh=round(speed, 1),
                    warning=state == "Warning",
                )
            )
    if state == "Warning":
        event(
            db,
            row,
            source,
            "Speed threshold",
            f"{speed:g} km/h · screening threshold {row.threshold} km/h",
            when,
        )
    if low:
        db.flush()
        previous = db.scalar(
            select(GatewayReading)
            .filter_by(device_id=row.id, source=source)
            .where(GatewayReading.id != result.id)
            .order_by(GatewayReading.id.desc())
            .limit(1)
        )
        if not previous or previous.readings.get("battery_soc_pct", 100) >= 25:
            event(
                db,
                row,
                source,
                "Low battery",
                f"Reported charge {packet.battery_soc_pct:g}%",
                when,
            )
    return result


def event(db, row, source, kind, detail, when):
    db.add(
        RoadEvent(
            run_id=row.run_id,
            source=source,
            segment_id=row.segment_id,
            event_type=kind,
            description=f"{row.code} · {detail}",
            observed_at=when,
            confidence=1,
        )
    )


def scenario_timestamp(tick_count):
    return datetime(2025, 11, 12, 6, tzinfo=timezone.utc) + timedelta(
        minutes=20 * tick_count
    )


def tick(db, row, seed, speed=None):
    row.tick += 1
    rng = Random(f"{seed}:{row.code.rsplit('-', 1)[-1]}:{row.tick}")
    baseline = scenario_timestamp(row.tick)
    hour = baseline.hour + baseline.minute / 60
    light = max(0, 1 - abs(hour - 7) / 7)
    solar = round(row.panel_w * light * rng.uniform(0.65, 1), 2)
    last = db.scalar(
        select(GatewayReading)
        .filter_by(device_id=row.id, source=SIM)
        .order_by(GatewayReading.id.desc())
        .limit(1)
    )
    charge = last.readings.get("battery_soc_pct", 72) if last else 72
    charge = round(
        max(
            0, min(100, charge + (solar * 0.82 - row.load_w) / 3 / row.battery_wh * 100)
        ),
        1,
    )
    present = speed is not None or rng.random() < (0.38 + 0.5 * light)
    speed = (
        (
            speed
            if speed is not None
            else round(max(8, min(119, rng.gauss(row.threshold + 4, 10))), 1)
        )
        if present
        else None
    )
    return persist(
        db,
        row,
        Packet(
            device_id=row.code,
            timestamp=baseline,
            radar_speed_kmh=speed,
            vehicle_present=present,
            battery_soc_pct=charge,
            battery_voltage_v=round(
                min(80, row.battery_wh / row.battery_ah * (0.88 + 0.17 * charge / 100)),
                2,
            ),
            solar_power_w=solar,
            load_power_w=row.load_w,
            temperature_c=round(21 + 12 * light, 1),
            uptime_seconds=row.tick * 5,
            firmware_version="Simulator v1",
        ),
        SIM,
    )


class Action(BaseModel):
    action: Literal["Start", "Pause", "Stop", "Disconnect", "Reconnect", "Inject"]
    speed: float | None = Field(default=None, ge=0, le=350)


@router.post("/devices/{device_id}/simulation")
def control(device_id: int, payload: Action, db: Session = Depends(get_db)):
    row = db.get(Device, device_id)
    if not row or row.connection != "Simulator":
        raise HTTPException(404, "Select a simulated node in this run.")
    now = scenario_timestamp(row.tick)
    if payload.action == "Inject":
        if payload.speed is None or row.state == "Disconnected":
            raise HTTPException(409, "Connect the simulated node and enter a speed.")
        tick(db, row, db.get(SimulationRun, row.run_id).seed, payload.speed)
    else:
        states = {
            "Start": "Running",
            "Pause": "Paused",
            "Stop": "Stopped",
            "Disconnect": "Disconnected",
            "Reconnect": "Running",
        }
        if (row.state == "Disconnected" and payload.action != "Reconnect") or (
            payload.action == "Reconnect" and row.state != "Disconnected"
        ):
            raise HTTPException(409, "Reconnect is available only after disconnection.")
        row.state = states[payload.action]
        if payload.action in ("Disconnect", "Reconnect"):
            event(
                db,
                row,
                SIM,
                "Node "
                + ("disconnected" if payload.action == "Disconnect" else "reconnected"),
                "Operator-triggered simulator transition",
                now,
            )
        if row.state == "Running":
            tick(db, row, db.get(SimulationRun, row.run_id).seed)
    db.commit()
    return row


def advance():
    with SessionLocal.begin() as db:
        db.execute(text("BEGIN IMMEDIATE"))
        active = db.get(SystemSetting, 1).active_run
        devices = db.scalars(
            select(Device).filter_by(
                run_id=active, connection="Simulator", state="Running"
            )
        )
        for row in devices:
            tick(db, row, db.get(SimulationRun, active).seed)
        if not DEMO:
            now = datetime.now(timezone.utc).replace(tzinfo=None)
            stale = db.scalars(
                select(Device)
                .filter_by(run_id=active, state="Online")
                .where(
                    Device.connection != "Simulator",
                    Device.heartbeat < now - HEARTBEAT_TIMEOUT,
                )
            )
            for row in stale:
                row.state = "Offline"
                event(
                    db,
                    row,
                    "LIVE_HARDWARE",
                    "Node heartbeat missing",
                    "No valid packets within two minutes",
                    now,
                )


@router.post("/gateway/telemetry", status_code=201)
def ingest(packet: Packet, db: Session = Depends(get_db)):
    if DEMO:
        raise HTTPException(
            403, "Physical ingestion is disabled in the jury workspace."
        )
    device = db.scalar(select(Device).filter_by(code=packet.device_id))
    if not device or device.connection == "Simulator":
        raise HTTPException(404, "Register the physical gateway in this run.")
    result = persist_live(db, device, packet)
    db.commit()
    return result


def persist_live(db, device, packet, raw=None):
    if packet.device_id != device.code:
        raise HTTPException(
            422, "Packet device identifier does not match this instrument."
        )
    when = utc_naive(packet.timestamp)
    if device.heartbeat and when <= device.heartbeat.replace(tzinfo=None):
        raise HTTPException(409, "Duplicate or out-of-order heartbeat.")
    if when > datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=5):
        raise HTTPException(422, "Gateway timestamp is in the future.")
    result = persist(db, device, packet, "LIVE_HARDWARE", raw)
    if when >= utc_naive(datetime.now(timezone.utc)) - HEARTBEAT_TIMEOUT:
        if device.state == "Offline":
            event(
                db,
                device,
                "LIVE_HARDWARE",
                "Node heartbeat resumed",
                "Received a valid packet",
                when,
            )
        device.state = "Online"
    db.flush()
    segment = db.get(Segment, device.segment_id)
    if segment.source == "OPEN_MAP_REFERENCE":
        from .assessments import recalculate

        recalculate(db, segment)
    return result


@router.get("/devices/{device_id}/diagnostics")
def diagnostics(device_id: int, db: Session = Depends(get_db)):
    if not db.get(Device, device_id):
        raise HTTPException(404, "Device unavailable in this run.")
    return list(
        db.scalars(
            select(GatewayReading)
            .filter_by(device_id=device_id)
            .order_by(GatewayReading.id.desc())
            .limit(30)
        )
    )


class WarningOutput(BaseModel):
    device_id: str
    warning_state: Literal["Normal", "Caution", "Warning", "Unavailable"]
    source: Literal["SIMULATED_TELEMETRY", "LIVE_HARDWARE"] | None
    threshold_kmh: int
    sample_timestamp: datetime | None


@router.get("/devices/{device_id}/warning")
def warning_output(device_id: int, db: Session = Depends(get_db)) -> WarningOutput:
    """Read-only contract for a future feedback sign controller."""
    device = db.get(Device, device_id)
    if not device:
        raise HTTPException(404, "Device unavailable in this run.")
    simulated = device.connection == "Simulator"
    reading = db.scalar(
        select(GatewayReading)
        .filter_by(device_id=device.id, source=SIM if simulated else "LIVE_HARDWARE")
        .order_by(GatewayReading.timestamp.desc())
        .limit(1)
    )
    now = utc_naive(datetime.now(timezone.utc))
    usable = reading is not None and (
        device.state != "Disconnected"
        if simulated
        else reading.timestamp >= now - timedelta(seconds=5)
    )
    return WarningOutput(
        device_id=device.code,
        warning_state=reading.warning_state if usable else "Unavailable",
        source=reading.source if reading else None,
        threshold_kmh=reading.readings.get("threshold_kmh", device.threshold)
        if usable
        else device.threshold,
        sample_timestamp=reading.timestamp if reading else None,
    )
