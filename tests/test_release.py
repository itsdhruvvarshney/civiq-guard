"""Release regressions for recovery, privacy, provenance and duplicate actions."""

from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe
from threading import Event, Thread
from types import SimpleNamespace

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend import audit_workflow
from backend.auth import COOKIE, digest
from backend.database import SessionLocal
from backend.entities import SessionToken
from backend.gps import Track, parse
from backend.main import app
from backend.verification import statistics
from backend.video_pipeline import candidate, detections, photometry


@pytest.fixture
def operator(credentials):
    with TestClient(app) as client:
        assert client.post("/api/auth/login", json=credentials).is_success
        yield client


def test_expired_session_and_invalid_password(operator, credentials):
    with SessionLocal.begin() as db:
        token = db.scalar(
            select(SessionToken).filter_by(digest=digest(operator.cookies[COOKIE]))
        )
        token.expires = int(
            (datetime.now(timezone.utc) - timedelta(seconds=1)).timestamp()
        )
    assert operator.get("/api/dashboard").status_code == 401
    assert (
        operator.post(
            "/api/auth/login", json={**credentials, "password": token_urlsafe(16)}
        ).status_code
        == 401
    )
    assert operator.post("/api/auth/login", json=credentials).is_success
    assert operator.get("/api/dashboard").is_success


def test_recover_audit_with_same_files(operator, tmp_path, monkeypatch):
    vehicle = operator.get("/api/dashboard").json()["vehicles"][0]
    clip = tmp_path / "release.mp4"
    writer = cv2.VideoWriter(str(clip), cv2.VideoWriter_fourcc(*"mp4v"), 5, (96, 64))
    assert writer.isOpened()
    for index in range(10):
        writer.write(np.full((64, 96, 3), index * 2, dtype=np.uint8))
    writer.release()
    metadata = {
        "name": "Retry QA audit",
        "vehicle_id": vehicle["id"],
        "corridor": vehicle["corridor"],
        "captured_at": "2025-11-04T19:00:00Z",
        "redact": "false",
    }
    endpoint = "/api/audits/submit"
    assert (
        operator.post(
            endpoint, data=metadata, files={"file": ("wrong.txt", b"x")}
        ).status_code
        == 415
    )
    assert (
        operator.post(
            endpoint, data=metadata, files={"file": ("broken.mp4", b"x")}
        ).status_code
        == 422
    )

    def fail(*args, **kwargs):
        raise OSError("Test evidence write failure")

    with monkeypatch.context() as patch:
        patch.setattr(audit_workflow, "analyse", fail)
        row = operator.post(
            endpoint, data=metadata, files={"file": (clip.name, clip.read_bytes())}
        )
        assert row.status_code == 202, row.text
    audit_id = row.json()["id"]
    data = operator.get("/api/dashboard").json()
    assert next(a for a in data["audits"] if a["id"] == audit_id)["status"] == "FAILED"
    assert operator.post(f"/api/audits/{audit_id}/retry").status_code == 202
    data = operator.get("/api/dashboard").json()
    assert (
        next(a for a in data["audits"] if a["id"] == audit_id)["status"] == "COMPLETED"
    )
    frame = next(f for f in data["frames"] if f["audit_id"] == audit_id)
    assert frame["positioning"] is None and frame["segment_id"] is None
    assert operator.post(f"/api/audits/{audit_id}/retry").status_code == 409

    alert = operator.post(
        "/api/incidents/sos", json={"contact": "QA callback", "details": "Privacy test"}
    )
    assert alert.is_success
    viewer = {"name": "release-viewer", "password": token_urlsafe(16), "role": "Viewer"}
    assert operator.post("/api/account/users", json=viewer).is_success
    with TestClient(app) as client:
        assert client.post("/api/auth/login", json=viewer).is_success
        assert client.get(f"/api/audits/{audit_id}/video").status_code == 403
        assert client.get(f"/api/evidence/{frame['id']}/image").status_code == 403
        assert client.delete(f"/api/audits/{audit_id}/evidence").status_code == 403
        for path, collection in [
            ("/api/dashboard", "incidents"),
            ("/api/incidents", "items"),
        ]:
            incident = next(
                i
                for i in client.get(path).json()[collection]
                if i["id"] == alert.json()["id"]
            )
            assert incident["contact"] is None


def test_sos_repeat_is_idempotent(operator):
    body = {
        "location_label": "Release exercise",
        "latitude": 11.23,
        "longitude": 78.18,
        "details": "Verify local duplicate handling",
    }
    first = operator.post("/api/incidents/sos", json=body).json()
    again = operator.post("/api/incidents/sos", json=body).json()
    assert first["id"] == again["id"]
    assert again["provenance"] == "SIMULATED_TELEMETRY"
    assert not operator.post(
        "/api/incidents/sos", json={**body, "longitude": 181}
    ).is_success
    assert operator.patch(
        "/api/incidents/" + str(first["id"]),
        json={"status": "CLOSED", "resolution": "Test complete"},
    ).is_success
    third = operator.post("/api/incidents/sos", json=body).json()
    assert third["id"] != first["id"]


def test_gpx_tracking_photometry_and_statistics():
    gpx = b"""<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
      <trkpt lat="11.22" lon="78.16"><time>2025-11-04T19:00:00Z</time></trkpt>
      <trkpt lat="11.23" lon="78.17"><time>2025-11-04T19:00:04Z</time></trkpt>
      </trkseg></trk></gpx>"""
    points = parse(gpx, ".gpx")
    location = Track(points).locate(points[0].timestamp.timestamp() + 2)
    assert location["latitude"] == pytest.approx(11.225)
    assert location["accuracy_m"] is None
    black = photometry(np.zeros((32, 64, 3), dtype=np.uint8))
    assert black["underexposure"] == 1 and black["blur"] == 0
    white = photometry(np.full((32, 64, 3), 255, dtype=np.uint8))
    assert white["glare"] == 1 and white["underexposure"] == 0
    boxes = [
        {"track": 1, "box": [40, 57, 60, 70]},
        {"track": 2, "box": [45, 58, 62, 71]},
    ]
    history = {}
    for _ in range(2):
        _, history, flagged = candidate(boxes, (100, 100, 3), history)
        assert not flagged
    assert candidate(boxes, (100, 100, 3), history)[2]
    assert statistics(range(19), 8)["p85"] is None
    measured = statistics(range(20, 40), 29)
    assert (
        measured["p85"] == 36
        and measured["above"] == 10
        and sum(measured["bins"]) == measured["n"]
    )


def test_detector_output_drops_bad_boxes_and_uncalibrated_scores():
    class Array:
        def __init__(self, values):
            self.values = values

        def cpu(self):
            return self

        def tolist(self):
            return self.values

    boxes = SimpleNamespace(
        cls=Array([0, 1, 2, 0, 0]),
        id=Array([4, -1, 6, 7, 8]),
        conf=Array([0.9, 0.83, 0.9, float("nan"), 0.9]),
        xyxy=Array(
            [
                [1, 2, 9, 10],
                [2, 2, 10, 12],
                [0, 0, 11, 11],
                [0, 0, 12, 11],
                [10, 0, 5, 11],
            ]
        ),
    )
    detector = SimpleNamespace(
        names={0: "person", 1: "car", 2: "toaster"},
        track=lambda *args, **kwargs: [SimpleNamespace(boxes=boxes)],
    )
    result = detections(detector, np.zeros((12, 12, 3), dtype=np.uint8))
    assert [row["label"] for row in result] == ["person", "car"]
    assert [row["track"] for row in result] == [4, None]
    assert result[0]["confidence"] == 0.9


def test_shutdown_waits_for_active_recovery(monkeypatch):
    started = Event()
    shutdown = Event()
    finish = Event()
    closed = Event()

    def recover():
        started.set()
        assert finish.wait(5)

    def run_client():
        with TestClient(app):
            assert shutdown.wait(5)
        closed.set()

    monkeypatch.setattr(audit_workflow, "recover_jobs", recover)
    worker = Thread(target=run_client)
    worker.start()
    try:
        assert started.wait(5)
        shutdown.set()
        assert not closed.wait(0.1)
    finally:
        finish.set()
        shutdown.set()
        worker.join(5)
    assert closed.is_set()
