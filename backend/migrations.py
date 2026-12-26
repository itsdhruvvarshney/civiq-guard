"""Additive upgrades for existing Stage 1 workspaces."""

from sqlalchemy import inspect

COLUMNS = {
    "users": {"role": "TEXT NOT NULL DEFAULT 'Administrator'", "display_name": "TEXT"},
    "segments": {
        "corridor": "TEXT NOT NULL DEFAULT 'Demonstration corridor'",
        "category": "TEXT NOT NULL DEFAULT 'Rural connector'",
        "threshold": "INTEGER NOT NULL DEFAULT 50",
    },
    "vehicles": {
        "camera": "TEXT",
        "status": "TEXT NOT NULL DEFAULT 'Active'",
        "corridor": "TEXT NOT NULL DEFAULT 'Demonstration corridor'",
        "last_sync": "DATETIME",
    },
    "devices": {
        "name": "TEXT",
        "firmware": "TEXT",
        "connection": "TEXT NOT NULL DEFAULT 'Simulator'",
        "installation": "TEXT NOT NULL DEFAULT 'Survey'",
        "latitude": "FLOAT",
        "longitude": "FLOAT",
        "state": "TEXT NOT NULL DEFAULT 'Stopped'",
        "heartbeat": "DATETIME",
        "tick": "INTEGER NOT NULL DEFAULT 0",
        "battery_wh": "FLOAT NOT NULL DEFAULT 212",
        "battery_ah": "FLOAT NOT NULL DEFAULT 17",
        "load_w": "FLOAT NOT NULL DEFAULT 8",
        "panel_w": "FLOAT NOT NULL DEFAULT 30",
    },
    "audits": {
        "name": "TEXT",
        "corridor": "TEXT",
        "captured_at": "DATETIME",
        "sample_fps": "INTEGER NOT NULL DEFAULT 5",
        "visibility_cutoff": "INTEGER NOT NULL DEFAULT 55",
        "gps_file": "TEXT",
        "retention_days": "INTEGER NOT NULL DEFAULT 30",
        "redact": "BOOLEAN NOT NULL DEFAULT 1",
    },
    "jobs": {"progress": "INTEGER NOT NULL DEFAULT 0"},
    "interventions": {
        "assignee": "TEXT",
        "completion_notes": "TEXT",
        "completed_at": "DATETIME",
        "completed_result": "JSON",
    },
    "road_events": {"state": "TEXT NOT NULL DEFAULT 'Pending'", "assignee": "TEXT"},
    "incidents": {
        "latitude": "FLOAT",
        "longitude": "FLOAT",
        "contact": "TEXT",
        "resolution": "TEXT",
    },
    "reviews": {"notes": "TEXT"},
}


def upgrade(connection):
    for table, columns in COLUMNS.items():
        existing = {c["name"] for c in inspect(connection).get_columns(table)}
        for name, definition in columns.items():
            if name not in existing:
                connection.exec_driver_sql(
                    f"ALTER TABLE {table} ADD COLUMN {name} {definition}"
                )
