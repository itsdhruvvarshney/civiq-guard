# CIVIQ GUARD

**Scan Wide. Deploy Narrow.**

CIVIQ GUARD is a local road-safety operations workspace. It connects fleet audits and road observations to explainable screening priorities, targeted interventions and before-and-after evidence. Published national figures, simulated telemetry, video inference, human review and physical measurements carry distinct provenance.

## Screenshots

![Command centre with an offline corridor map, risk ranking and radar indicators](docs/command-centre.png)

[Road intelligence map](docs/network-map.png) · [Edge device simulator and power monitoring](docs/edge-device.png)

## Start the jury demonstration

From the repository root, install and build once. Use Python 3.11 or later and Node.js 20.19+ on 20.x, 22.13+ on 22.x, or 24+.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
.\.venv\Scripts\python.exe run.py --jury
~~~

Open [CIVIQ GUARD](http://127.0.0.1:8000), click **Enter jury demo**, then select **Start jury walkthrough**. This creates an isolated demo session with no shared password. The first startup automatically seeds the database. If port 8000 is occupied, run the jury launcher with `--port 8010` and open [port 8010](http://127.0.0.1:8010). After installation and build, the demo uses bundled JavaScript, system fonts, local GeoJSON, local evidence and SQLite. The [jury presentation guide](docs/DEMO_GUIDE.md) follows the complete product journey.

## Features and architecture

| Stage | Workflow |
| --- | --- |
| Scan wide | Fleet registry, queued video/GPS audits, synthetic jury clip, traces, retention, review and retry |
| Analyse | Optional YOLOv8n/ByteTrack, OpenCV photometry, attributed GeoJSON curve screening, linked evidence |
| Prioritise | Score decomposition, evidence confidence and coverage, history, human review and map layers |
| Deploy narrow | Intervention planning, radar and solar simulator, UART/RS485 and ESP32 adapter boundaries, warning logic |
| Verify | Before-and-after periods, evidence gaps, local SOS records and CSV/PDF reports |

React, TypeScript and Leaflet render data from a single loopback FastAPI service. SQLAlchemy stores run-scoped records in SQLite and video files stay on the local filesystem. [Architecture](docs/ARCHITECTURE.md) · [API contracts](docs/API_CONTRACTS.md) · [AI methodology](docs/AI_METHODOLOGY.md)

## Private workspace and configuration

Start the built frontend and API together with the private workspace enabled.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
~~~

The first private operator sets a password. Use **Fleet & Audits** to upload an authorised outward-facing clip and an optional timestamped GPS CSV or GPX. The base packages enable OpenCV. YOLOv8n requires compatible local ultralytics and lap packages plus approved weights at `models/yolov8n.pt`.

For frontend development with Vite, run `python run.py --demo` after installing the packages. It starts the private FastAPI server and Vite dev server. Open [Vite](http://127.0.0.1:5173). Configure the proxy through `frontend/.env.local` using [the frontend example](frontend/.env.example).

[The root configuration example](.env.example) documents shell environment settings for the private data directory and optional serial connection. The launcher reads the process environment. Run `python -m backend.seed` to initialise the selected workspace without starting the server. Add `--seed 428` to create and activate a new, reproducible run while retaining prior runs. [Hardware integration and test mode](docs/HARDWARE_INTEGRATION.md)

## Test

~~~powershell
python -m pip install -r requirements-dev.txt
python -m pytest -q
ruff check backend tests run.py
npm run lint --prefix frontend
npm run typecheck --prefix frontend
npm run build --prefix frontend
~~~

The [release test report](docs/TEST_REPORT.md) documents the network-blocked browser runs, hardware fixtures, database checks and exact reproduction commands.

## Research and limitations

Local research metadata covers MoRTH’s *Road Accidents in India 2024*, the WHO road traffic injuries fact sheet, the WHO-hosted speed management manual and Hi-Link’s product and protocol documentation. [Provenance and publisher references](docs/DATA_PROVENANCE.md)

Demo coordinates are illustrative. The application screens road segments for field review. Engineering calibration, independent AI validation on local clips, physical device and sign commissioning, and an authorised emergency-dispatch integration remain field work. SOS records stay in the local review queue. A separate dependency cache is needed for installation on a machine that is already disconnected.
