#!/usr/bin/env python3
"""Start the local FastAPI backend and Vite frontend after dependencies are installed."""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"


def main() -> int:
    parser = argparse.ArgumentParser(description="Run CIVIQ GUARD locally")
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Start the local workspace using persisted simulation runs",
    )
    parser.add_argument(
        "--jury",
        action="store_true",
        help="Serve the built app with isolated one-click demo access",
    )
    parser.add_argument("--port", type=int, default=8000, help="Loopback port in jury mode")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    if not args.jury and args.port != 8000:
        parser.error("--port is available in jury mode")
    if args.jury:
        if not (FRONTEND / "dist/index.html").is_file():
            parser.error(
                "Build with npm run build --prefix frontend before starting jury mode."
            )
        import uvicorn

        os.environ["CIVIQ_JURY_DEMO"] = "1"
        uvicorn.run("backend.main:app", host="127.0.0.1", port=args.port)
        return 0
    if not args.demo:
        parser.error("Use --demo to start the local workspace")
    npm = shutil.which("npm")
    if not npm:
        print("npm was not found. Install Node.js 20+ first.", file=sys.stderr)
        return 1
    if not (FRONTEND / "node_modules").exists():
        print(
            "Frontend packages are missing. Run `cd frontend && npm install` once, then retry.",
            file=sys.stderr,
        )
        return 1

    commands = [
        [
            sys.executable,
            "-m",
            "uvicorn",
            "backend.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        [npm, "run", "dev", "--", "--host", "127.0.0.1"],
    ]
    processes: list[subprocess.Popen] = []
    try:
        processes.append(subprocess.Popen(commands[0], cwd=ROOT))
        time.sleep(1.2)
        processes.append(subprocess.Popen(commands[1], cwd=FRONTEND))
        print("CIVIQ GUARD local workspace started.")
        print("Frontend: http://127.0.0.1:5173")
        print("Local API schema: http://127.0.0.1:8000/openapi.json")
        print("Press Ctrl+C to stop both services.")
        while all(proc.poll() is None for proc in processes):
            time.sleep(0.5)
        return next(
            (proc.returncode or 0 for proc in processes if proc.poll() is not None), 0
        )
    except KeyboardInterrupt:
        return 0
    finally:
        for proc in processes:
            if proc.poll() is None:
                proc.send_signal(signal.SIGTERM)
        for proc in processes:
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
