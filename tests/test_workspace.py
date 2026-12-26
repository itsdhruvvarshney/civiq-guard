import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.contracts import render
from backend.database import ROOT, engine
from backend.main import app
from backend.simulation import initialise


@pytest.fixture(scope="module")
def client(credentials):
    with TestClient(app) as c:
        assert c.post("/api/auth/login", json=credentials).status_code == 200
        assert c.delete("/api/auth/session").status_code == 200
        assert c.get("/api/dashboard").status_code == 401
        assert c.post("/api/auth/login", json=credentials).status_code == 200
        yield c


def read(client):
    response = client.get("/api/dashboard")
    assert response.status_code == 200, response.text[:250]
    return response.json()


def test_contract_is_current():
    assert render() == (ROOT / "frontend/src/contracts.ts").read_text(encoding="utf8")


def test_replay_and_run_isolation(client):
    original = read(client)
    active = original["active"]
    try:
        first = client.post("/api/simulations", json={"seed": 0}).json()
        a = read(client)
        assert first["id"] == a["active"]
        assert not a["reviews"]
        assert all(s["run_id"] == a["active"] for s in a["segments"])
        segment = original["segments"][0]["id"]
        assert client.get("/api/segments/" + segment).status_code == 404
        assert client.patch("/api/interventions/1", json={"quantity": 5}).status_code == 404
        assert client.post("/api/incidents/sos", json={"segment_id": segment}).status_code == 404
        assert client.post("/api/simulations", json={"seed": -1}).status_code == 422
        assert (
            client.post("/api/simulations/reset", headers={"X-Run-Id": str(active)}).status_code == 409
        )
        assert client.post("/api/simulations", json={"seed": 0}).is_success
        b = read(client)
        assert b["active"] != a["active"]
        for key, field in [
            ("segments", "risk_score"),
            ("risks", "inputs"),
            ("speeds", "speed_kmh"),
            ("solar", "battery_pct"),
            ("observations", "classes"),
        ]:
            assert [i[field] for i in a[key]] == [i[field] for i in b[key]]
        assert client.post("/api/simulations/reset").is_success
        initialise()
        assert len(read(client)["runs"]) == len(original["runs"]) + 3
        assert client.post(f"/api/simulations/{first['id']}/activate").is_success
        assert read(client)["segments"] == a["segments"]
    finally:
        assert client.post(f"/api/simulations/{active}/activate").is_success


def test_consistency(client):
    d = read(client)
    for row in d["verification"]:
        ids = [t["id"] for t in d["telemetry"] if t["device_id"] == row["device_id"]][::-1]
        for window, identifiers in [
            (row["before"], ids[: len(ids) // 2]),
            (row["after"], ids[len(ids) // 2 :]),
        ]:
            values = [v["speed_kmh"] for v in d["speeds"] if v["telemetry_id"] in identifiers]
            assert sum(window["bins"]) == window["n"] == len(values)
            assert window["mean"] == round(sum(values) / len(values), 1)
    for risk in d["risks"]:
        assert risk["passes"] == sum(o["segment_id"] == risk["segment_id"] for o in d["observations"])
        assert risk["score"] == round(
            sum(d["weights"][key] * v for key, v in risk["inputs"].items()), 2
        )
    assert {row["title"] for row in d["references"]} >= {
        "Road Accidents in India 2024",
        "Road traffic injuries",
        "Speed management, second edition",
        "HLK-LD2415H vehicle speed radar",
        "HLK-LD2415H speed radar specification and protocol",
    }
    assert all(r["source"] == "RESEARCH_REFERENCE" for r in d["references"])
    assert all(
        row["source"] == "SIMULATED_TELEMETRY"
        for key in ("solar", "speeds", "observations")
        for row in d[key]
    )
    with engine.connect() as conn:
        assert not conn.execute(text("PRAGMA foreign_key_check")).all()
    for url in ["overview", "audits", "events", "interventions", "reports/summary", "incidents"]:
        assert client.get("/api/" + url).status_code == 200


def test_review_and_geometry(client):
    d = read(client)
    event = d["events"][0]
    assert client.patch(f"/api/events/{event['id']}", json={"decision": "CONFIRMED"}).is_success
    assert read(client)["reviews"][0]["source"] == "HUMAN_VERIFIED"
    assert (
        client.post("/api/geometry/screen", json={"type": "Feature", "geometry": {}}).status_code == 422
    )
    result = client.post(
        "/api/geometry/screen",
        json={
            "type": "Feature",
            "properties": {},
            "geometry": {
                "type": "LineString",
                "coordinates": [[77, 28], [77.0005, 28], [77.0005, 28.0005]],
            },
        },
    )
    assert result.is_success
    assert read(client)["screens"][0]["result"] == result.json()


def test_clip(client, tmp_path):
    clip = tmp_path / "test.avi"
    video = cv2.VideoWriter(str(clip), cv2.VideoWriter_fourcc(*"MJPG"), 5, (96, 64))
    for i in range(15):
        video.write(np.full((64, 96, 3), i * 10, dtype=np.uint8))
    video.release()
    with clip.open("rb") as file:
        result = client.post("/api/audits/upload", files={"file": ("test.avi", file, "video/avi")})
    assert result.is_success, result.text
    key = result.json()["id"]
    response = client.post(f"/api/audits/{key}/analyse")
    assert response.is_success, response.text
    assert response.json()["result"]["sampled_frames"] == 3
    d = read(client)
    assert d["audits"][0]["source"] == "VIDEO_INFERENCE"
    assert d["jobs"][0]["status"] == "COMPLETE"
    if not d["health"]["yolo_available"]:
        assert client.post(f"/api/audits/{key}/detect").status_code == 409
    invalid = client.post("/api/audits/upload", files={"file": ("broken.avi", b"invalid")})
    assert client.post("/api/audits/" + str(invalid.json()["id"]) + "/analyse").status_code == 422
    assert read(client)["jobs"][0]["status"] == "FAILED"


def test_gateway_contract_and_diagnostics(client, monkeypatch):
    from io import BytesIO

    from pydantic import ValidationError

    from backend.serial_bridge import read_frame

    class Stream(BytesIO):
        def read_until(self, sep, limit):
            return self.readline(limit)

    monkeypatch.delenv("CIVIQ_SERIAL_PORT", raising=False)
    assert client.post("/api/gateway/sample").status_code == 409
    frame = b'{"model":"HLK-LD2415H","device":"G1","speed_kmh":36,"watts":9.4,"battery_pct":76}'
    assert read_frame(Stream(frame + b"\n")).speed_kmh == 36
    with pytest.raises(ValidationError):
        read_frame(Stream(frame.replace(b"76", b"125") + b"\n"))
    with pytest.raises(ValueError):
        read_frame(Stream(frame))
    assert read(client)["hardware"] == []


def test_invalid_workflows(client):
    assert client.post("/api/incidents/sos", json={"details": " "}).status_code == 422
    assert (
        client.post(
            "/api/geometry/screen", json={"type": "FeatureCollection", "features": []}
        ).status_code
        == 422
    )
    assert client.post("/api/simulations", json={"seed": "99"}).status_code == 422
    assert client.get("/api/reports/export.csv?run_id=999999").status_code == 409
    assert client.patch("/api/interventions/1", json={"quantity": -1}).status_code == 422
    assert client.patch("/api/interventions/1", json={"status": "INVALID"}).status_code == 422


def test_plan_creation_and_human_history(client):
    d = read(client)
    targets = {p["segment_id"] for p in d["plans"]}
    segment = next(s["id"] for s in d["segments"] if s["id"] not in targets)
    payload = {"segment_id": segment, "quantity": 2, "unit_cost_inr": 4150}
    result = client.post("/api/interventions", json=payload)
    assert result.status_code == 200, result.text
    assert client.post("/api/interventions", json=payload).status_code == 409
    stored = read(client)
    assert stored["reviews"][0]["intervention_id"] == result.json()["id"]
    assert stored["plans"][0]["status"] == "PROPOSED"
    assert stored["verification"] == d["verification"]


def test_persisted_auth_and_isolation(client, credentials):
    assert client.post("/api/auth/setup", json=credentials).status_code == 409
    assert client.post("/api/auth/login", json={**credentials, "name": "other"}).status_code == 401
    assert client.get("/api/auth/session").json()["name"] == credentials["name"]
    assert not client.get("/api/dashboard").json().get("users")
    response = client.post("/api/simulations/reset", headers={"Origin": "http://example.org"})
    assert response.status_code == 403
