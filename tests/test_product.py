from datetime import datetime, timezone
from secrets import token_urlsafe
from time import monotonic, sleep

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.device_runtime import HiLinkASCII
from backend.gps import Track, parse
from backend.main import app


@pytest.fixture
def operator(credentials):
    with TestClient(app) as client:
        assert client.post("/api/auth/login", json=credentials).is_success
        yield client


def test_role_access(operator):
    account = {"name": "review-only", "password": token_urlsafe(16), "role": "Viewer"}
    assert operator.post("/api/account/users", json=account).is_success
    with TestClient(app) as viewer:
        assert viewer.post("/api/auth/login", json=account).json()["role"] == "Viewer"
        assert viewer.get("/api/dashboard").is_success
        assert viewer.post("/api/simulations", json={"seed": 1}).status_code == 403
        assert viewer.get("/api/account/users").status_code == 403
    assert operator.post("/api/auth/demo").status_code == 404


def test_track_interpolation_and_radar_frame():
    points = parse(
        b"timestamp,latitude,longitude,accuracy\n2025-01-01T00:00:00Z,28,77,12\n"
        b"2025-01-01T00:00:10Z,28.001,77.001,14\n",
        ".csv",
    )
    track = Track(points)
    result = track.locate(points[0].timestamp.timestamp() + 5)
    assert result["latitude"] == pytest.approx(28.0005)
    assert result["accuracy_m"] == 14
    assert track.locate(points[0].timestamp.timestamp() - 1) is None
    packet = HiLinkASCII().decode(b"V-052.4\r\n", "RAD-1", datetime.now(timezone.utc))
    assert packet.radar_speed_kmh == 52.4
    assert packet.direction == "Departing"
    with pytest.raises(ValueError):
        HiLinkASCII().decode(b"V+99.1\r\n", "RAD-1", datetime.now(timezone.utc))


def test_audit_reaches_segment_and_persists_frames(operator, tmp_path):
    geometry = {
        "type": "Feature",
        "properties": {"name": "Test access road"},
        "geometry": {
            "type": "LineString",
            "coordinates": [[76.999, 28.25], [77.005, 28.25], [77.006, 28.251]],
        },
    }
    roads = operator.post(
        "/api/geometry/roads",
        json={
            "corridor": "GPS test",
            "category": "Access road",
            "attribution": "Survey test fixture",
            "geometry": geometry,
        },
    )
    assert roads.is_success, roads.text
    segment = roads.json()["segments"][0]
    vehicle = operator.post(
        "/api/fleet",
        json={"code": "TEST-BUS", "kind": "Government bus", "corridor": "GPS test"},
    )
    assert vehicle.is_success, vehicle.text
    clip = tmp_path / "video.mp4"
    out = cv2.VideoWriter(str(clip), cv2.VideoWriter_fourcc(*"mp4v"), 5, (96, 64))
    for _ in range(10):
        out.write(np.full((64, 96, 3), 18, dtype=np.uint8))
    out.release()
    gps = b"timestamp,latitude,longitude,accuracy\n2025-11-01T02:00:00Z,28.25,77,4\n2025-11-01T02:00:09Z,28.25,77.001,4\n"
    response = operator.post(
        "/api/audits/submit",
        data={
            "name": "Test corridor audit",
            "vehicle_id": vehicle.json()["id"],
            "corridor": "GPS test",
            "captured_at": "2025-11-01T02:00:00Z",
            "sample_fps": 5,
        },
        files={
            "file": ("video.mp4", clip.read_bytes(), "video/mp4"),
            "gps": ("track.csv", gps, "text/csv"),
        },
    )
    assert response.status_code == 202, response.text
    audit = response.json()["id"]
    data = operator.get("/api/dashboard").json()
    audit_record = next(a for a in data["audits"] if a["id"] == audit)
    assert audit_record["status"] == "COMPLETED", audit_record
    evidence = next(f for f in data["frames"] if f["audit_id"] == audit)
    assert evidence["segment_id"] == segment
    assert evidence["source"] == "VIDEO_INFERENCE"
    assert operator.get(f"/api/evidence/{evidence['id']}/image").content.startswith(
        b"\xff\xd8"
    )
    assert operator.get(f"/api/audits/{audit}/track").json()[0]["accuracy"] == 4
    risk = next(r for r in data["assessment_history"] if r["segment_id"] == segment)
    assert risk["dimensions"]["speed"] is None
    with TestClient(app) as outsider:
        assert outsider.get(f"/api/audits/{audit}/video").status_code == 401
    assert operator.delete(f"/api/audits/{audit}/evidence").is_success
    assert operator.get(f"/api/evidence/{evidence['id']}/image").status_code == 404


def test_device_controls_and_radar_persistence(operator):
    snapshot = operator.get("/api/dashboard").json()
    device = snapshot["devices"][0]
    path = f"/api/devices/{device['id']}/simulation"
    fractional = device["threshold"] + 0.4
    assert operator.post(path, json={"action": "Inject", "speed": fractional}).is_success
    snapshot = operator.get("/api/dashboard").json()
    window = next(row for row in snapshot["telemetry"] if row["device_id"] == device["id"])
    reading = next(row for row in snapshot["speeds"] if row["telemetry_id"] == window["id"])
    assert reading["speed_kmh"] == fractional and reading["warning"]
    assert operator.post(path, json={"action": "Start"}).json()["state"] == "Running"
    assert operator.post(path, json={"action": "Pause"}).json()["state"] == "Paused"
    assert operator.post(path, json={"action": "Inject", "speed": 82}).is_success
    packets = operator.get(f"/api/devices/{device['id']}/diagnostics").json()
    assert packets[0]["readings"]["radar_speed_kmh"] == 82
    assert packets[0]["source"] == "SIMULATED_TELEMETRY"
    assert packets[0]["warning_state"] == "Warning"
    warning = operator.get(f"/api/devices/{device['id']}/warning").json()
    assert (
        warning["warning_state"] == "Warning"
        and warning["source"] == "SIMULATED_TELEMETRY"
    )
    assert operator.post(path, json={"action": "Disconnect"}).is_success
    assert (
        operator.post(path, json={"action": "Inject", "speed": 82}).status_code == 409
    )
    assert operator.post(path, json={"action": "Reconnect"}).is_success
    assert operator.post(path, json={"action": "Stop"}).is_success
    for kind in ["assessment", "audit", "speed", "device", "intervention", "impact"]:
        report = operator.get(f"/api/reports/{kind}/csv")
        assert report.is_success
        assert "source" in report.text


def test_physical_gateway_isolated_and_validated(operator, monkeypatch):
    from io import BytesIO

    from backend import serial_bridge

    geometry = {
        "type": "Feature",
        "geometry": {
            "type": "LineString",
            "coordinates": [[77, 28.27], [77.01, 28.27], [77.02, 28.27]],
        },
    }
    response = operator.post(
        "/api/geometry/roads",
        json={
            "geometry": geometry,
            "corridor": "Gateway corridor",
            "category": "Access road",
            "attribution": "Synthetic test geometry",
        },
    )
    segment = response.json()["segments"][0]
    response = operator.post(
        "/api/devices",
        json={
            "code": "TEST-NATIVE",
            "name": "Native adapter test",
            "segment_id": segment,
            "mode": "Survey",
            "connection": "UART",
            "installation": "Survey",
        },
    )
    assert response.is_success, response.text
    device = response.json()
    packet = {
        "device_id": device["code"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "battery_soc_pct": 21,
        "radar_speed_kmh": 82,
        "vehicle_present": True,
    }
    result = operator.post("/api/gateway/telemetry", json=packet)
    assert result.status_code == 201, result.text
    assert result.json()["source"] == "LIVE_HARDWARE"
    assert operator.post("/api/gateway/telemetry", json=packet).status_code == 409
    assert (
        operator.post(
            "/api/gateway/telemetry", json={**packet, "battery_soc_pct": 111}
        ).status_code
        == 422
    )

    class MockPort(BytesIO):
        def read_until(self, separator, size):
            return self.readline(size)

    monkeypatch.setattr(serial_bridge, "diagnostic", lambda: "")
    monkeypatch.setattr(
        serial_bridge, "serial_stream", lambda: MockPort(b"V-079.5\r\n")
    )
    monkeypatch.setenv("CIVIQ_SERIAL_BAUD", "9600")
    monkeypatch.setenv("CIVIQ_RADAR_UNITS", "km/h")
    path = f"/api/gateway/devices/{device['id']}"
    serial = operator.post(path + "/read")
    assert serial.is_success, serial.text
    assert serial.json()["reading"]["direction"] == "Departing"
    dashboard = operator.get("/api/dashboard").json()
    assert any(
        e["event_type"] == "Low battery" and e["segment_id"] == segment
        for e in dashboard["events"]
    )
    assert any(
        r["segment_id"] == segment and r["source"] == "LIVE_HARDWARE"
        for r in dashboard["assessment_history"]
    )
    assert "79.5" in operator.get("/api/reports/speed/csv").text

    class MonitorPort(MockPort):
        def read_until(self, separator, size):
            sleep(0.02)
            return super().read_until(separator, size)

    monkeypatch.setattr(
        serial_bridge, "serial_stream", lambda: MonitorPort(b"V+078.3\r\n")
    )
    assert operator.post(path + "/connection", json={"action": "Connect"}).is_success
    try:
        until = monotonic() + 3
        while monotonic() < until:
            status = operator.get(path + "/connection").json()
            if status["state"] == "Receiving valid packets":
                break
            sleep(0.03)
        else:
            pytest.fail("Serial monitor did not persist the fixture frame")
        assert "78.3" in operator.get("/api/reports/speed/csv").text
        assert status["raw_hex"].startswith("56 2b")
    finally:
        assert operator.post(
            path + "/connection", json={"action": "Disconnect"}
        ).is_success
        serial_bridge.monitor.join()
    for kind in ("assessment", "audit", "speed", "device", "intervention", "impact"):
        pdf = operator.get(f"/api/reports/{kind}/pdf")
        assert pdf.headers["content-type"] == "application/pdf"
        assert pdf.content.startswith(b"%PDF-1.4") and pdf.content.endswith(b"%%EOF\n")


def test_workspace_review_and_completion(operator):
    data = operator.get("/api/dashboard").json()
    segment = next(
        s
        for s in data["segments"]
        if s["source"] == "SIMULATED_TELEMETRY"
        and not any(d["segment_id"] == s["id"] for d in data["devices"])
    )
    response = operator.post(
        "/api/interventions",
        json={
            "segment_id": segment["id"],
            "category": "Lighting assessment",
            "reason": "Measure nighttime visibility",
            "quantity": 1,
            "unit_cost_inr": 0,
        },
    )
    assert response.is_success, response.text
    plan = response.json()
    path = f"/api/interventions/{plan['id']}"
    assert operator.patch(
        path, json={"status": "APPROVED", "assignee": "Field reviewer"}
    ).is_success
    assert operator.patch(
        path, json={"status": "COMPLETED", "completion_notes": "Survey recorded"}
    ).is_success
    state = operator.get("/api/dashboard").json()
    plan = next(p for p in state["plans"] if p["id"] == plan["id"])
    assert plan["completed_result"]["before"]["n"] == 0
    assert "p85" in plan["completed_result"]["missing"]
    sos = operator.post(
        "/api/incidents/sos",
        json={
            "exercise": False,
            "latitude": 28.45,
            "longitude": 77.43,
            "details": "Operator report",
        },
    )
    assert sos.json()["source"] == "HUMAN_VERIFIED"
    assert (
        operator.patch(
            f"/api/incidents/{sos.json()['id']}",
            json={
                "status": "ACKNOWLEDGED",
                "resolution": "Reviewed locally",
            },
        ).json()["resolution"]
        == "Reviewed locally"
    )
