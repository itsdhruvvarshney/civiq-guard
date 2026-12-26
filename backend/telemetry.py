from math import ceil
from statistics import mean

from .field import (
    Device,
    DeviceTelemetry,
    SolarTelemetry,
    SpeedObservation,
    VerificationRecord,
)


def distribution(samples, threshold):
    """Compute nearest-rank P85 and fixed 20 km/h bins for the two trial periods."""
    ordered = sorted(samples)
    return dict(
        n=len(samples),
        mean=round(mean(samples), 1),
        p85=ordered[ceil(0.85 * len(samples)) - 1],
        above=sum(v > threshold for v in samples),
        bins=[sum(lo <= v < lo + 20 for v in samples) for lo in range(0, 120, 20)],
    )


def record_window(add, node, at, speeds, battery, watts, deployed):
    warnings = [deployed and v > node.threshold for v in speeds]
    reading = add(
        DeviceTelemetry,
        device_id=node.id,
        observed_at=at,
        health="LOW CHARGE" if battery < 35 else "NOMINAL",
        warnings=sum(warnings),
    )
    add(SolarTelemetry, telemetry_id=reading.id, watts=watts, battery_pct=battery)
    for speed, warning in zip(speeds, warnings):
        add(SpeedObservation, telemetry_id=reading.id, speed_kmh=speed, warning=warning, flush=False)


def simulate_node(add, rng, segment, plan, history, base_speed, limit):
    deployed = plan.status == "DEPLOYED"
    node = add(
        Device,
        segment_id=segment.id,
        code=f"R{segment.run_id}-{segment.id[-3:]}",
        model="HLK-LD2415H",
        threshold=limit,
        mode="Feedback" if deployed else "Survey",
    )
    charge = rng.randint(48, 76) if deployed else rng.randint(25, 67)
    samples = [[], []]
    for i, observation in enumerate(history):
        phase = int(i >= len(history) // 2)
        enabled = deployed and bool(phase)
        daylight = observation.light == "Day"
        watts = round(rng.uniform(12, 26), 1) if daylight else 0
        charge = round(min(100, max(12, charge + watts * 0.54 - 7)), 1)
        speeds = [
            min(119, max(8, round(rng.gauss(base_speed - (7 if enabled else 0), 9))))
            for _ in range(sum(observation.classes.values()))
        ]
        samples[phase].extend(speeds)
        record_window(add, node, observation.observed_at, speeds, charge, watts, enabled)
    if deployed:
        add(
            VerificationRecord,
            intervention_id=plan.id,
            device_id=node.id,
            before=distribution(samples[0], limit),
            after=distribution(samples[1], limit),
        )
    return node, samples[0]
