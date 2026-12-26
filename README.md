# CIVIQ GUARD

**Scan Wide. Deploy Narrow.** Evidence-driven rural road risk discovery and targeted speed-safety intervention.

This repository starts as a working local proof of concept based on the project specification and five supplied dashboard references. It is deliberately honest about what is and is not connected.

## What is implemented

- **Road Intelligence:** segment shortlist, risk-band map schematic, stored risk records, segment details, risk-factor contributions and GeoJSON import for curve screening.
- **Risk Analysis:** road-video upload, real OpenCV frame sampling, mean luminance, underexposed-pixel ratio, glare ratio, local contrast and blur indicator. Results are persisted with the audit.
- **Risk scoring:** the configurable weighted formula from the project specification (`0.30H + 0.25V + 0.20G + 0.15E + 0.10L`) with evidence confidence stored/displayed separately.
- **Interventions:** editable quantities and planning unit costs, computed totals, and a review / approval / deployment status workflow.
- **Emergencies:** incident review queue and a local test SOS record. The test action does not call 112 or contact anyone.
- **Reports:** segment CSV export and browser print / Save as PDF.
- **Local refresh:** dashboard reads the API every 10 seconds and reflects updates written to SQLite.

## Important truth-in-data rules

- First-run sample records are explicitly labelled **DEMO FIXTURE / ILLUSTRATIVE DEMO DATA**. They are not field observations, real NH-27 audit results, or real incident records.
- The corridor map is a schematic until you import verified GeoJSON. It does not imply surveyed coordinates.
- Curve screening from GeoJSON is a candidate finder only. It returns **FIELD SURVEY REQUIRED** and is not an engineering-grade radius or a safe-speed calculation.
- OpenCV visibility values are photometric indicators from the uploaded clip. The current endpoint analyses the whole frame; it does not claim a measured visibility distance, stopping sight distance or certified safety grade.
- YOLO / ByteTrack is **not enabled by default**. To activate it, install the optional `ultralytics` package and put an approved `yolov8n.pt` file in `models/`. The current video analysis endpoint does not silently substitute mock detections.
- Radar, ESP32 hardware, fleet GPS, police camera, ambulance, hospital and emergency dispatch integrations are not connected. Test SOS events remain local records.
- Intervention cost values are preliminary planning estimates, not vendor quotations or a procurement BOQ. Deployment and impact claims require site verification and measured before/after data.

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

Interactive API docs: <http://127.0.0.1:8000/docs>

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
