import importlib.util
from datetime import datetime, timezone

from .database import ROOT
from .hosting import EVIDENCE_UNAVAILABLE, HOSTED
from .serial_bridge import diagnostic


def health():
    yolo_available = not HOSTED and (
        all(
            importlib.util.find_spec(name) is not None
            for name in ("ultralytics", "lap")
        )
        and (ROOT / "models" / "yolov8n.pt").exists()
    )
    return {
        "status": "ok",
        "serial_issue": "Physical devices use the local workspace."
        if HOSTED
        else diagnostic(),
        "evidence_uploads": not HOSTED,
        "evidence_notice": EVIDENCE_UNAVAILABLE if HOSTED else "",
        "physical_devices": not HOSTED,
        "service": "CIVIQ GUARD API",
        "mode": "HOSTED WORKSPACE" if HOSTED else "OFFLINE SIMULATION",
        "opencv_available": not HOSTED,
        "yolo_available": yolo_available,
        "yolo_note": "Local ultralytics, lap installation and models/yolov8n.pt required."
        if not yolo_available
        else "Local YOLO weights found. Inference requires a compatible local tracker.",
        "radar_connected": False,
        "dispatch_connected": False,
        "data_notice": "Seeded dashboard records are labelled DEMO FIXTURE / SIMULATED_TELEMETRY. No live fleet, radar, police, or hospital feed is connected.",
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
    }
