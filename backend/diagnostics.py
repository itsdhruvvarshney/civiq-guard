import importlib.util
from datetime import datetime, timezone

from .database import ROOT
from .serial_bridge import diagnostic


def health():
    yolo_available = (
        all(importlib.util.find_spec(name) is not None for name in ("ultralytics", "lap"))
        and (ROOT / "models" / "yolov8n.pt").exists()
    )
    return {
        "status": "ok",
        "serial_issue": diagnostic(),
        "service": "CIVIQ GUARD API",
        "mode": "OFFLINE SIMULATION",
        "opencv_available": True,
        "yolo_available": yolo_available,
        "yolo_note": "Local ultralytics, lap installation and models/yolov8n.pt required."
        if not yolo_available
        else "Local YOLO weights found. Inference requires a compatible local tracker.",
        "radar_connected": False,
        "dispatch_connected": False,
        "data_notice": "Seeded dashboard records are labelled DEMO FIXTURE / SIMULATED_TELEMETRY. No live fleet, radar, police, or hospital feed is connected.",
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
    }
