"""Prevent test mutations from reaching the operator database."""

import os
import secrets
from tempfile import TemporaryDirectory

import pytest

workspace = TemporaryDirectory()
os.environ["CIVIQ_DATA_DIR"] = workspace.name


def pytest_sessionfinish(session, exitstatus):
    from backend.database import engine

    engine.dispose()
    workspace.cleanup()


@pytest.fixture(scope="session")
def credentials():
    from fastapi.testclient import TestClient

    from backend.main import app

    account = {"name": "tester", "password": secrets.token_urlsafe(18)}
    with TestClient(app) as operator:
        assert operator.get("/api/dashboard").status_code == 401
        assert operator.post("/api/auth/setup", json=account).status_code == 200
    return account
