"""Generate run-scoped operational reports for CSV and PDF download."""

import csv
import io

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .dashboard import COLLECTIONS
from .database import get_db
from .entities import utcnow
from .evidence import GatewayReading
from .field import Device, DeviceTelemetry, SpeedObservation
from .models import Intervention
from .report_pdf import render_pdf

router = APIRouter()

REPORTS = {
    "assessment": (
        "Road segment assessment",
        "segments",
        ("id", "road", "risk_score", "risk_level", "confidence"),
        "Weighted screening index. Local evidence quality and coverage vary. Field review is required.",
    ),
    "audit": (
        "Fleet audit",
        "audits",
        ("id", "name", "original_filename", "status", "captured_at"),
        "Audit inventory and processing status. Detection and photometric measures depend on local inputs.",
    ),
    "speed": (
        "Radar speed observations",
        "speeds",
        ("segment_id", "device", "timestamp", "speed_kmh", "threshold_kmh", "warning"),
        "Radar and simulated speed samples. Compare sources separately. Thresholds are screening settings.",
    ),
    "device": (
        "Roadside device health",
        "devices",
        ("code", "model", "connection", "state", "heartbeat"),
        "Registry state and most recent heartbeat. Installation and field status require verification.",
    ),
    "intervention": (
        "Intervention plan",
        "plans",
        ("id", "segment_id", "title", "status", "assignee", "basis"),
        "Operator decisions and field-survey proposals. Costs are planning estimates.",
    ),
    "impact": (
        "Impact verification",
        "verification",
        ("intervention_id", "before", "after"),
        "Descriptive comparison. Differences depend on coverage and field conditions.",
    ),
}


def speed_records(db):
    history = db.execute(
        select(SpeedObservation, DeviceTelemetry, Device)
        .join(DeviceTelemetry, SpeedObservation.telemetry_id == DeviceTelemetry.id)
        .join(Device, DeviceTelemetry.device_id == Device.id)
        .order_by(SpeedObservation.id)
    )
    for sample, window, device in history:
        yield (
            device.segment_id,
            device.code,
            window.observed_at.isoformat(),
            sample.speed_kmh,
            device.threshold,
            sample.warning,
            sample.source,
        )
    physical = db.execute(
        select(GatewayReading, Device)
        .join(Device)
        .where(GatewayReading.source == "LIVE_HARDWARE")
        .order_by(GatewayReading.id)
    )
    for sample, device in physical:
        speed = sample.readings.get("radar_speed_kmh")
        if speed is not None:
            yield (
                device.segment_id,
                device.code,
                sample.timestamp.isoformat(),
                speed,
                sample.readings.get("threshold_kmh"),
                sample.warning_state == "Warning",
                sample.source,
            )


def observation_summary(value):
    return ", ".join(
        f"{key}={value[key]}" for key in ("n", "mean", "p85", "above") if key in value
    )


def records(db, collection, fields):
    if collection == "speeds":
        yield from speed_records(db)
        return
    if collection == "verification":
        completed = {
            plan.id: plan.completed_result
            for plan in db.scalars(
                select(Intervention).where(Intervention.completed_result.is_not(None))
            )
        }
        for plan_id, result in completed.items():
            yield (
                plan_id,
                observation_summary(result["before"]),
                observation_summary(result["after"]),
                result["source"],
            )
    else:
        completed = {}
    model = COLLECTIONS[collection]
    for row in db.scalars(select(model).order_by(model.id)):
        if collection == "verification" and row.intervention_id in completed:
            continue
        values = [getattr(row, key) for key in fields]
        yield (
            *[
                observation_summary(value) if isinstance(value, dict) else value
                for value in values
            ],
            row.source,
        )


def cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


@router.get("/reports/{kind}/{format}")
def export(kind: str, format: str, db: Session = Depends(get_db)):
    if kind not in REPORTS or format not in {"csv", "pdf"}:
        raise HTTPException(404, "Choose a report family and CSV or PDF.")
    title, collection, fields, methods = REPORTS[kind]
    generated = utcnow().isoformat(timespec="seconds")
    run = db.info["run"]
    headers = (*fields, "source")
    rows = records(db, collection, fields)
    if format == "pdf":
        content = render_pdf(
            title, headers, rows, f"Run {run} | Generated {generated} UTC", methods
        )
        media = "application/pdf"
    else:
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(
            [
                "report",
                "generated_utc",
                "run_id",
                "methodology_and_limitations",
                *headers,
            ]
        )
        for row in rows:
            writer.writerow(
                [kind, generated, run, methods, *(cell(value) for value in row)]
            )
        content = output.getvalue()
        media = "text/csv"
    return Response(
        content,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="civiq-{kind}.{format}"',
        },
    )
