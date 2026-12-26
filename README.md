# CIVIQ GUARD

**Scan Wide. Deploy Narrow.** Evidence-driven rural road risk discovery and targeted speed-safety intervention.

CIVIQ GUARD runs on a local FastAPI and SQLite workspace with a bundled React and Leaflet interface. The preloaded scenario connects fleet audits, road evidence, risk priorities, roadside devices and impact comparisons.

## Jury demonstration

Install dependencies once from the repository root, then build and start the application.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
.\.venv\Scripts\python.exe run.py --jury
```

Open <http://127.0.0.1:8000> and select the jury demo on the sign-in page. The jury database is isolated under data/jury. The demo uses bundled geometry, simulated observations and local research records. After installation and build, normal demo operation works without internet access.

For private access, start the built app with `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`. The first private operator sets a password. Private access enables evidence uploads and optional hardware integration. Local YOLOv8n needs compatible ultralytics and lap packages and an approved models/yolov8n.pt file. OpenCV photometry remains available with the base requirements.

- [Architecture](docs/ARCHITECTURE.md)
- [Implementation and verification](docs/BUILD_PLAN.md)
- [Source and evidence provenance](docs/DATA_PROVENANCE.md)
- [API contracts and hardware configuration](docs/API_CONTRACTS.md)

## Stack

- Frontend: React + Vite + Leaflet / React-Leaflet + lucide-react
- Backend: FastAPI + SQLAlchemy + SQLite
- Video indicators: OpenCV + NumPy
- Geospatial screening: GeoJSON + local metric conversion (pyproj / OSMnx can be added for larger-area production workflows)

## Requirements

- Python 3.11+
- Node.js 20+
- npm

## Run locally (macOS / Windows / Linux)

### 1. Backend

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\\Scripts\\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

API health: <http://127.0.0.1:8000/api/health>

API schema: <http://127.0.0.1:8000/openapi.json>

### 2. Frontend (a second terminal)

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>.

Once dependencies are installed, both services can also be started together from the repository root:

```bash
python run.py --demo
```

The Vite app expects the backend at `http://127.0.0.1:8000/api`. Copy `frontend/.env.example` to `frontend/.env` and edit `VITE_API_BASE` to change it.

## Video analysis workflow

1. Open **Risk Analysis**.
2. Upload an authorised, outward-facing road video (MP4 / MOV / AVI / MKV / WEBM, maximum 250 MB).
3. Select **Analyse clip**.
4. Read the actual sampled-frame metrics. The result lists camera and road-ROI limitations.

The first version calculates photometric indicators, not exact road-user near-misses or vehicle speed. Add a defined road ROI and a tested YOLO + ByteTrack pipeline only after you have a permitted sample video and a suitable local model.

## GeoJSON workflow

1. Open **Road Intelligence**.
2. Select **Import GeoJSON**.
3. Upload a valid GeoJSON `Feature` or `FeatureCollection` containing `LineString` / `MultiLineString` road geometry.
4. Review the candidate count and field-survey warning.

For a production map, add verified road identifiers, segment boundaries, CRS metadata and surveyed geometry. The initial map remains schematic until valid GeoJSON is supplied.

## Automated tests

```bash
pytest -q
```

## Next engineering milestones

1. Add a labelled India-road test set and integrate YOLO + ByteTrack with per-class evaluation, track IDs, evidence frames and deduplication across independent audit runs.
2. Add timestamp-synchronised GPS traces and segment matching with explicit coordinate accuracy.
3. Add OSMnx / pyproj-based road graph preparation and field-survey overlays.
4. Add measured traffic exposure, audit-pass denominators, repeated-event aggregation and configurable risk calibration.
5. Add ESP32 firmware / serial bridge using the same tested node state machine, then a verified radar input.
6. Add role-based authentication, data retention, privacy redaction and authorised external integrations before any real deployment.

## Repository hygiene

Uploaded video data, the SQLite database, model weights and derived private evidence are excluded from Git by `.gitignore`. Commit only assets whose licence and sharing permission are known.
