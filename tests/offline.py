"""Run the production UI on a disposable database, with local Playwright and Chromium."""

import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import uvicorn

if not Path("frontend/dist/index.html").is_file():
    raise SystemExit("Run npm run build --prefix frontend first.")
with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    port = listener.getsockname()[1]

with tempfile.TemporaryDirectory() as tmp:
    import cv2
    import numpy as np

    clip = os.path.join(tmp, "generated.avi")
    writer = cv2.VideoWriter(clip, cv2.VideoWriter_fourcc(*"MJPG"), 5, (96, 64))
    for i in range(15):
        writer.write(np.full((64, 96, 3), i * 10, dtype=np.uint8))
    writer.release()
    track = Path(tmp, "generated.csv")
    track.write_text(
        "timestamp,latitude,longitude,accuracy\n"
        "2025-11-04T19:00:00Z,11.2219,78.161,9\n"
        "2025-11-04T19:00:06Z,11.2220,78.162,9\n",
        encoding="utf-8",
    )
    sys.path.insert(0, str(Path.cwd()))
    env = dict(
        os.environ,
        TEST_PORT=str(port),
        CIVIQ_DATA_DIR=tmp,
        TEST_CLIP=clip,
        TEST_TRACK=str(track),
    )
    os.environ["CIVIQ_DATA_DIR"] = tmp
    jury = os.environ.get("CIVIQ_JURY_DEMO") == "1"

    # Block outbound Python sockets for every demo route, including video analysis.
    def local_only(event, args):
        if event == "socket.connect":
            address = args[1]
            if isinstance(address, tuple) and address[0] not in {"127.0.0.1", "::1"}:
                raise RuntimeError("External connection attempted during offline demo")

    sys.addaudithook(local_only)
    from backend.database import engine
    from backend.main import app

    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        for _ in range(80):
            if not thread.is_alive():
                raise RuntimeError("Temporary backend stopped")
            if server.started:
                break
            time.sleep(0.25)
        else:
            raise TimeoutError("Local API startup failed")
        exit_code = subprocess.call(["node", "tests/offline.cjs"], env=env, timeout=145)
    finally:
        server.should_exit = True
        thread.join(10)
        engine.dispose()
    if exit_code == 0 and jury:
        assert Path(tmp, "jury", "guard_v1.db").is_file()
        assert not Path(tmp, "guard_v1.db").exists()
    if exit_code == 0 and not jury:
        # Re-open the file from a new interpreter with the existing session and selected seed.
        subprocess.run(
            [
                sys.executable,
                "-c",
                "from backend.main import app; from backend.database import SessionLocal; from backend.entities import SystemSetting, User, SimulationRun; from sqlalchemy import select; db=SessionLocal(); assert db.get(SystemSetting,1).active_run==1; assert db.scalar(select(User)).name=='localtest'; assert len(db.scalars(select(SimulationRun)).all()) == 2; db.close()",
            ],
            check=True,
            env=env,
        )
    sys.exit(exit_code)
