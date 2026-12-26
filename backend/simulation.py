"""Version 1 synthetic corridor. All dates are fixed scenario time (IST)."""

import json
import math
from datetime import datetime, timedelta
from random import Random

from sqlalchemy import select

from .database import ROOT, Base, SessionLocal, engine, guard_transaction
from .engines import RISK_WEIGHTS, calculate_risk_score, screen_geojson_curves
from .entities import SIM, ResearchReference, SimulationRun, SystemSetting
from .field import (
    DetectionEvent,
    EvidenceAsset,
    Observation,
    ProcessingJob,
    RiskAssessment,
    Vehicle,
)
from .models import Audit, Incident, Intervention, RoadEvent, Segment
from .telemetry import simulate_node

DEFAULT_SEED = 2415
START = datetime(2025, 11, 3, 9)
# Speed offset, traffic count per window, night exposure penalty, conflict propensity
PROFILES = [
    (-8, 10, 22, 0.04),
    (10, 26, 55, 0.58),
    (3, 21, 28, 0.32),
    (15, 33, 63, 0.85),
    (-5, 12, 21, 0.08),
    (7, 25, 49, 0.54),
    (2, 15, 42, 0.24),
    (-3, 9, 30, 0.12),
]


def read_geometry():
    path = ROOT / "data/geometry/corridor.geojson"
    return json.loads(path.read_text(encoding="utf-8-sig"))["features"]


def passes(add, rng, segment, vehicles, profile):
    _, volume, penalty, propensity = profile
    history = []
    conflicts = 0
    for i in range(2 * rng.randint(3, 7)):
        night = i % 2
        at = START + timedelta(
            days=i // 2, hours=11 * night, minutes=int(segment.km_start)
        )
        fleet = vehicles[i % len(vehicles)]
        counts = {
            "Car": max(1, round(rng.gauss(volume * 0.42, 2))),
            "Motorcycle": rng.randint(2, volume // 2),
            "Truck": rng.randint(1, 5),
            "Pedestrian": rng.randint(0, 1 if night else volume // 5),
        }
        visibility = max(5, min(98, round(rng.gauss(88 - night * penalty, 6))))
        name = f"{fleet.code}-{segment.id}-{i:02}.mp4"
        audit = add(
            Audit,
            vehicle_id=fleet.id,
            uploaded_at=at,
            original_filename=name,
            stored_filename=f"sim-{segment.run_id}-{name}",
            status="SIMULATED",
            result_json=json.dumps(
                dict(visibility=visibility, classes=counts, source=SIM)
            ),
        )
        add(EvidenceAsset, audit_id=audit.id, kind="Metadata only")
        add(ProcessingJob, audit_id=audit.id, engine="Scenario v1", status="COMPLETE")
        x, y = segment.coordinates[rng.randrange(1, len(segment.coordinates) - 1)]
        row = add(
            Observation,
            audit_id=audit.id,
            segment_id=segment.id,
            observed_at=at,
            longitude=x,
            latitude=y,
            light="Night" if night else "Day",
            visibility=visibility,
            classes=counts,
        )
        history.append(row)
        for category, count in counts.items():
            if count:
                add(
                    DetectionEvent,
                    audit_id=audit.id,
                    observation_id=row.id,
                    category=category,
                    count=count,
                    flush=False,
                )
        conflict = rng.random() < propensity * (0.7 + 0.3 * night)
        conflicts += conflict
        if conflict or visibility < 45 or i == 0:
            kind = (
                "Possible conflict"
                if conflict
                else "Low visibility"
                if visibility < 45
                else "Exposure"
            )
            detail = (
                "Close approach during mixed traffic. Check separation."
                if conflict
                else f"Visibility index {visibility}/100 · {sum(counts.values())} road users."
            )
            add(
                RoadEvent,
                observation_id=row.id,
                segment_id=segment.id,
                event_type=kind,
                description=detail,
                confidence=round(0.5 + visibility * 0.004, 2),
                observed_at=at,
            )
    return history, conflicts


def assess(add, segment, history, conflicts, speeds, threshold, curves):
    night = [o.visibility for o in history if o.light == "Night"]
    n = len(history)
    above = sum(v > threshold for v in speeds) / max(1, len(speeds))
    exposure = sum(sum(o.classes.values()) for o in history) / n
    inputs = dict(
        hazard=round(
            100 * (0.6 * above + 0.4 * conflicts / n if speeds else conflicts / n)
        ),
        visibility=round(100 - sum(night) / len(night)),
        geometry=90 if curves["candidate_count"] else 15,
        exposure=min(100, round(exposure * 3)),
        local_evidence=min(100, conflicts * 20),
    )
    score = calculate_risk_score(inputs)
    confidence = min(96, round(4 * n + min(len(speeds), 120) * 0.25 + 15))
    segment.risk_score = score
    segment.risk_level = "HIGH" if score >= 70 else "MODERATE" if score >= 40 else "LOW"
    segment.confidence = confidence
    segment.factors_json = json.dumps(
        [dict(label=k, value=round(v * RISK_WEIGHTS[k], 2)) for k, v in inputs.items()]
    )
    add(
        RiskAssessment,
        segment_id=segment.id,
        inputs=inputs,
        score=score,
        confidence=confidence,
        passes=n,
        curve_screen=curves,
    )


def generate(db, seed):
    rng = Random(seed)
    run = SimulationRun(seed=seed)
    db.add(run)
    db.flush()

    def add(entity, flush=True, **values):
        row = entity(run_id=run.id, **values)
        db.add(row)
        if flush:
            db.flush()
        return row

    vehicles = [
        add(Vehicle, code=code, kind=kind)
        for code, kind in [
            ("BUS-04", "Government bus"),
            ("PAT-02", "Police patrol"),
            ("BUS-12", "Government bus"),
        ]
    ]
    km = 0
    for index, feature in enumerate(read_geometry()):
        profile = PROFILES[index]
        points = feature["geometry"]["coordinates"]
        length = round(
            sum(
                math.hypot((x - u) * 98, (y - v) * 110.54)
                for (x, y), (u, v) in zip(points, points[1:])
            ),
            2,
        )
        code = feature["properties"]["code"]
        segment = add(
            Segment,
            id=code if run.id == 1 else f"R{run.id}-{code}",
            road=feature["properties"]["road"],
            coordinates=points,
            km_start=km,
            km_end=round(km + length, 2),
            length_km=length,
            risk_score=0,
            risk_level="LOW",
            confidence=0,
        )
        km = segment.km_end
        history, conflicts = passes(add, rng, segment, vehicles, profile)
        threshold = 50
        speeds = []
        if index in (1, 3, 5, 6):
            deployed = index in (1, 5)
            plan = add(
                Intervention,
                segment_id=segment.id,
                title="Solar speed-feedback micro-node",
                category="Speed management",
                quantity=1,
                unit_cost_inr=18500,
                status="DEPLOYED" if deployed else "PROPOSED",
                basis="Survey radar baseline · verify power, mounting and approach sight lines.",
            )
            device, speeds = simulate_node(
                add,
                rng,
                segment,
                plan,
                history,
                threshold + profile[0] + rng.uniform(-3, 3),
                threshold,
            )
            if deployed:
                device.mode = "Feedback"
        else:
            # No radar coverage: the hazard input uses repeat conflict exposure only.
            speeds = []
        curves = screen_geojson_curves(feature)
        assess(add, segment, history, conflicts, speeds, threshold, curves)
        if index in (3, 5):
            add(
                Incident,
                segment_id=segment.id,
                incident_type="Conflict review",
                severity="HIGH",
                location_label=segment.road,
                details="Review simulated close approach.",
            )
    setting = db.get(SystemSetting, 1)
    if setting:
        setting.active_run = run.id
    else:
        db.add(SystemSetting(id=1, active_run=run.id))
    db.flush()
    return run


def initialise():
    from .migrations import upgrade

    with engine.begin() as connection:
        guard_transaction(connection)
        Base.metadata.create_all(connection)
        if connection.dialect.name == "sqlite":
            upgrade(connection)
    with SessionLocal.begin() as db:
        guard_transaction(db)
        from .auth import bootstrap

        bootstrap(db)
        if not db.get(SystemSetting, 1):
            generate(db, DEFAULT_SEED)
        references = json.loads(
            (ROOT / "data/references.json").read_text(encoding="utf-8-sig")
        )
        for item in references:
            existing = db.scalar(
                select(ResearchReference).filter_by(title=item["title"])
            )
            if not existing:
                db.add(ResearchReference(**item))
            else:
                for field, value in item.items():
                    setattr(existing, field, value)
