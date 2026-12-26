"""Exercise hosted mode against a dedicated, disposable TLS PostgreSQL database."""

import json
import os
from secrets import token_urlsafe

from fastapi.testclient import TestClient


def main():
    required = (
        "CIVIQ_HOSTED",
        "CIVIQ_DATABASE_URL",
        "CIVIQ_FRONTEND_ORIGIN",
        "RENDER_EXTERNAL_HOSTNAME",
    )
    if os.environ.get("CIVIQ_HOSTED") != "1" or not all(
        os.environ.get(key) for key in required
    ):
        raise SystemExit(
            "Configure hosted mode against a dedicated empty test PostgreSQL database."
        )
    # The test creates accounts and a second simulation run. Never point it at operational data.
    if os.environ.get("CIVIQ_DISPOSABLE_TEST") != "1":
        raise SystemExit(
            "Set CIVIQ_DISPOSABLE_TEST=1 for a dedicated disposable database."
        )
    username, password, proxy = "release-operator", token_urlsafe(32), token_urlsafe(32)
    os.environ.update(
        CIVIQ_BOOTSTRAP_USER=username,
        CIVIQ_BOOTSTRAP_PASSWORD=password,
        CIVIQ_PROXY_TOKEN=proxy,
    )

    from backend.main import app
    from backend.database import engine

    origin = os.environ["CIVIQ_FRONTEND_ORIGIN"]
    base = "https://" + os.environ["RENDER_EXTERNAL_HOSTNAME"]
    with TestClient(app, base_url=base) as client:
        headers = {"Origin": origin, "X-Civiq-Proxy-Token": proxy}
        assert client.get("/api/health").json()["evidence_uploads"] is False
        assert client.get("/api/auth/session").status_code == 403
        assert client.get("/openapi.json", headers=headers).status_code == 404
        assert (
            client.post(
                "/api/auth/setup",
                headers=headers,
                json={"name": username, "password": password},
            ).status_code
            == 404
        )
        response = client.post(
            "/api/auth/login",
            headers=headers,
            json={"name": username, "password": password},
        )
        assert response.status_code == 200, response.text
        assert "Secure" in response.headers["set-cookie"]
        assert "HttpOnly" in response.headers["set-cookie"]
        assert response.headers["access-control-allow-origin"] == origin

        def snapshot():
            response = client.get("/api/dashboard", headers=headers)
            assert response.status_code == 200, response.text
            return response.json()

        data = snapshot()
        assert all(
            data[key]
            for key in (
                "segments",
                "vehicles",
                "audits",
                "references",
                "plans",
                "verification",
                "devices",
            )
        )
        assert "SIMULATED_TELEMETRY" in json.dumps(data["telemetry"])
        assert client.post("/api/audits/upload", headers=headers).status_code == 503
        assert client.post("/api/gateway/telemetry", headers=headers).status_code == 503
        assert (
            client.post(
                "/api/simulations",
                headers={**headers, "Origin": "https://other.vercel.app"},
                json={"seed": 4},
            ).status_code
            == 403
        )
        created = client.post("/api/simulations", headers=headers, json={"seed": 284})
        assert created.status_code == 200, created.text
        data = snapshot()
        node = data["devices"][0]
        reading = client.post(
            f"/api/devices/{node['id']}/simulation",
            headers=headers,
            json={"action": "Inject", "speed": 82.4},
        )
        assert reading.status_code == 200, reading.text
        assert snapshot()["gateway_readings"][0]["source"] == "SIMULATED_TELEMETRY"
        segment = data["segments"][0]["id"]
        response = client.post(
            f"/api/risk/{segment}/reassess", headers=headers, json={}
        )
        assert response.status_code == 200, response.text
        proposal = client.post(
            "/api/interventions",
            headers=headers,
            json={
                "segment_id": segment,
                "category": "Road markings",
                "quantity": 1,
                "unit_cost_inr": 500,
            },
        )
        assert proposal.status_code == 200, proposal.text
        plan_url = f"/api/interventions/{proposal.json()['id']}"
        for status in ("APPROVED", "COMPLETED"):
            decision = client.patch(plan_url, headers=headers, json={"status": status})
            assert decision.status_code == 200, decision.text
        assert any(
            p["completed_result"]
            for p in snapshot()["plans"]
            if p["id"] == proposal.json()["id"]
        )
        incident = client.post(
            "/api/incidents/sos",
            headers=headers,
            json={"details": "Integration exercise"},
        )
        assert incident.status_code == 200, incident.text
        assert (
            client.patch(
                f"/api/incidents/{incident.json()['id']}",
                headers=headers,
                json={"status": "CLOSED"},
            ).status_code
            == 200
        )
        for resource in ("speed/csv", "assessment/pdf"):
            response = client.get("/api/reports/" + resource, headers=headers)
            assert response.status_code == 200, response.text
            assert "attachment" in response.headers["content-disposition"]
        session = client.cookies.get("guard_session")

    engine.dispose()
    from backend.simulation import initialise

    initialise()
    with TestClient(app, base_url=base) as client:
        client.cookies.set("guard_session", session)
        restored = client.get("/api/dashboard", headers=headers)
        assert restored.status_code == 200, restored.text
        assert restored.json()["active"] == created.json()["id"]
        assert any(i["status"] == "CLOSED" for i in restored.json()["incidents"])
    engine.dispose()
    print(
        "Hosted PostgreSQL: auth, origin checks, storage policy, snapshots, simulation, risk, SOS, exports and persistence passed."
    )


if __name__ == "__main__":
    main()
