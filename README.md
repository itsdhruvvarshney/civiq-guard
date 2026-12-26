# CIVIQ GUARD

### Scan Wide. Deploy Narrow.

**An Evidence-Driven Road Safety Intelligence Platform**

CIVIQ GUARD connects repeated observations from existing government mobility to road-risk screening, targeted roadside speed-safety infrastructure and before-and-after verification. It gives transport teams a way to move from a road observation to a documented field decision, with the underlying evidence and its limitations visible throughout.

[Workflow](#scan-wide-deploy-narrow) · [Platform showcase](#platform-showcase) · [Architecture](#system-architecture) · [Hardware blueprint](#hardware-blueprint) · [Run locally](#run-locally-on-windows)

## The problem

Crash reports help explain where harm has already occurred. Preventive planning also needs repeat observations of speed, road geometry, visibility and interactions between road users. On rural and secondary roads, those observations may come from separate teams or be collected at irregular intervals. A road authority needs to know which stretches warrant a field survey, what evidence supports that judgement and whether a treatment changed the conditions it was intended to address.

India recorded **487,707 reported road accidents**, **177,175 fatalities** and **471,441 injuries** in 2024. National Highways accounted for **31.0% of reported accidents** and **36.6% of reported fatalities**. These national benchmarks come from MoRTH's 2024 report and remain separate from the platform's illustrative corridor records. [MoRTH executive summary, PDF p. 28](https://morth.gov.in/backend/documents/uploaded/Road%20Accidents%20in%20India%20-%202024.pdf#page=28)

The WHO road traffic injuries fact sheet identifies speed as a factor in crash risk and injury severity. The WHO-hosted speed management manual describes engineering, speed-limit setting and monitoring as parts of a wider speed management programme. CIVIQ GUARD uses speed distributions and threshold exceedances as inputs to field review, with treatment and site decisions left to the responsible authority. [WHO road traffic injuries](https://www.who.int/en/news-room/fact-sheets/detail/road-traffic-injuries) · [Speed management manual](https://cdn.who.int/media/docs/default-source/documents/health-topics/road-traffic-injuries/3146-wbk-speed-mgmt-2nd-edition-131023-electronic.pdf)

## Scan wide, deploy narrow

| Stage | Operating model |
| --- | --- |
| **Scan wide · Tier 1** | Use recurring journeys by buses and police patrol vehicles equipped with outward-facing dashcams and GPS. Ingest authorised clips and available traces as local audits. |
| **Analyse** | Extract road-user and photometric evidence from video. Screen road geometry for potential sharp curves. |
| **Prioritise** | Group repeated observations by road segment and review a score alongside its inputs, coverage, confidence and evidence date. |
| **Deploy narrow · Tier 2** | Survey selected locations and plan solar-powered roadside nodes that observe speed and can inform a local warning system. |
| **Verify** | Compare baseline and follow-up observation periods. Review sample size, visibility evidence, speed distributions and threshold exceedances before drawing conclusions. |

Wide observation coverage can reuse routes that already operate. Selective fixed infrastructure concentrates equipment, power and maintenance at locations where evidence warrants a closer look. The intervention record and verification windows preserve what was proposed, approved and observed.

## Platform showcase

![CIVIQ GUARD entry with the five workflow stages](docs/platform-entry.png)

![Command Centre with network coverage, ranked road segments and the speed profile](docs/command-centre.png)

- **[Road Intelligence Map](docs/network-map.png)** — Local corridor geometry, map layers and the evidence for a selected road.
- **[Risk Prioritisation](docs/risk-assessment.png)** — Ranked segments, tunable assessment weights, confidence and evidence.
- **[Edge Devices](docs/edge-device.png)** — Simulated radar warnings, battery state, solar power and estimated autonomy.
- **[Impact Verification](docs/impact-verification.png)** — Stored comparison windows and before-and-after speed distributions.

Screenshots show the running application with its illustrative scenario.

## Feature catalogue

- **Command Centre and Geographic Road Intelligence.** Review network coverage, fleet passes, priority segments, radar samples and evidence events. Pan and zoom an offline Leaflet map, change layers, filter the network, inspect GPS traces and open segment details.
- **Fleet and Audits.** Manage vehicle records, upload authorised video with optional CSV or GPX, monitor queued processing, retry interrupted jobs and inspect audit results.
- **AI Analysis and evidence management.** Inspect road-user outputs, potential conflict candidates, low-light measurements and curve screening. Review timestamped evidence, recorded GPS quality, retained originals and optionally pixelated derived frames.
- **Risk Prioritisation.** Compare ranked segments, available inputs, confidence and assessment revisions. Reassess with configurable weights and an operational speed threshold.
- **Speed Intelligence and Edge Devices.** Inspect speed distributions and percentiles, register devices, view solar and battery readings, calculate indicative autonomy and diagnose serial connections. Simulate operating, disconnected and reconnected states with explicit source labels.
- **Intervention Planner and Impact Verification.** Propose a treatment, assign an operator, record approval and completion, inspect stored comparisons and select observation windows.
- **SOS and Incident Centre.** Create a local manual SOS record, review evidence events and capture decisions, assignments and notes.
- **Research Centre and Reports.** Consult cached publisher references and the data dictionary. Export assessment, audit, speed, device, intervention and impact records as CSV or PDF.
- **Settings and access control.** Create an operator account, manage supported roles, inspect local diagnostics and switch between reproducible scenario runs. The optional **Explore the Workflow** control opens a dismissible product walkthrough.

## Three focused analysis engines

### A. Road-user detection and conflict screening

Optional **YOLOv8n** inference and **ByteTrack** tracking run locally on frames sampled with OpenCV. NumPy supports the image-space calculations. Supported classes include people, bicycles, motorcycles, cars, buses, trucks and selected animals. Recorded outputs can include class labels, confidence, boxes, tracker IDs, road-user exposure and occupancy in a road region of interest. Repeated proximity in the image can flag a potential interaction and produce an evidence frame for review. Exact time-to-collision, calibrated speed from video and confirmed conflicts require additional evidence. Full model inference requires local weights and optional dependencies. [AI methodology](docs/AI_METHODOLOGY.md)

### B. Night visibility and headlight-glare indicators

OpenCV derives mean luminance, underexposed-pixel ratio, bright low-saturation pixel ratio, local patch contrast and a Laplacian-based blur indicator. Linked frames can contribute segment-level photometric evidence when the GPS match is sufficiently supported. Bright pixels can reflect camera settings, compression or different light sources. The index supports screening and field review. [AI methodology](docs/AI_METHODOLOGY.md)

### C. GIS curve-risk screening

The application accepts locally supplied GeoJSON, including linework prepared from OpenStreetMap with appropriate attribution. OSMnx is an optional upstream acquisition tool. The built-in screen projects local coordinates to an approximate metric plane, evaluates consecutive triplets with three-point Menger curvature and flags potential sharp curves. The result calls for a field survey. Sparse geometry, coordinate uncertainty, grade, banking and road changes affect interpretation. [AI methodology](docs/AI_METHODOLOGY.md)

## System architecture

```mermaid
flowchart LR
    fleet["Government mobility<br/>Dashcams and GPS"] --> intake["Local audit ingestion<br/>Video, GPS and jobs"]
    intake --> detection["A · Road-user and conflict screening"]
    intake --> optics["B · Visibility and bright-pixel indicators"]
    roads["Local or attributed GeoJSON"] --> curves["C · Curve-risk screening"]
    detection --> risk["Road-segment prioritisation"]
    optics --> risk
    curves --> risk
    risk --> map["Geographic intelligence<br/>Map and evidence review"]
    map --> plan["Targeted intervention"]
    plan --> nodes["Tier 2 · Radar and solar nodes"]
    nodes --> verify["Before-and-after verification"]
    nodes --> gateway["Validated gateway telemetry"]
    gateway --> risk
    intake -.-> store[("SQLite and local evidence files")]
    gateway -.-> store
    verify -.-> store
```

- **Frontend.** React, TypeScript, Vite, Leaflet / React Leaflet, Lucide icons and local SVG and HTML visualisations.
- **Service and persistence.** Python, FastAPI, Pydantic, SQLAlchemy and SQLite. The loopback service serves the built UI and JSON API. SQLite stores audit, evidence, assessment, telemetry, intervention and review records. Uploaded files and derived media stay in the configured local data directory.
- **Processing.** OpenCV and NumPy for video, optional YOLOv8n and ByteTrack for inference, GeoJSON and Menger curvature for road screening. A local background workflow persists audit status and supports retries.
- **Hardware boundary.** HLK-LD2415H serial adapter, authenticated gateway validation and a deterministic simulator. Local diagnostics preserve connection state and expose observed data separately from simulated inputs.

[Architecture](docs/ARCHITECTURE.md) · [API contracts](docs/API_CONTRACTS.md) · [Build history](docs/BUILD_PLAN.md)

## Hardware blueprint

### Tier 1 · Fleet observation

Existing government buses and police patrol vehicles carry an outward-facing dashcam and a GPS source. The local audit records the capture start and can align clip time with a separately supplied GPS trace. The pipeline records positioning quality and leaves observations unassigned when a reliable segment match is unavailable. The fleet model and ingestion software are implemented. Vehicle permissions, mounting, time synchronisation and field capture remain deployment work.

### Tier 2 · Roadside speed feedback

The intended node combines an **HLK-LD2415H radar**, an **ESP32 or suitable serial gateway**, solar power, a charge controller, a battery and a speed-warning output. The software supports the documented native serial speed frame and a validated gateway JSON interface. UART/TTL levels and RS485 transport depend on the actual board, gateway and physical installation.

1. The operator registers the device against a surveyed segment. The gateway sends a device ID and offset-aware timestamp, plus available fields such as radar speed, battery voltage, charge and solar or load power.
2. The service validates values and timestamps, records source and connection state, and exposes normalized packets and raw diagnostic data.
3. Screening compares speed in km/h with the configured threshold and provides a read-only warning state for a future sign controller. An authorised engineer determines the field threshold, sign placement and installation suitability.
4. The design calculator estimates solar Wh/day as panel watts × equivalent sun hours × 0.82, load Wh/day as average watts × 24, and reserve hours as 80% of rated battery Wh divided by load watts. These efficiency and usable-capacity factors are planning assumptions. The illustrative battery assumption is **approximately 212 Wh / 17 Ah**. Actual energy, autonomy and charging behaviour require electrical and environmental validation.

| Readiness | Evidence |
| --- | --- |
| Designed | Fleet capture and selective solar-powered warning nodes |
| Software implemented | Node registry, native serial decoder, JSON gateway, diagnostic capture, timestamp validation and warning interface |
| Simulated | Radar packets, power telemetry, warning events, disconnect and reconnect |
| Physically tested | Pending. Release tests exercised the software boundary using a serial fixture |
| Commissioning pending | Radar calibration and aim, voltage and interface verification, site permissions, weather protection, solar sizing, battery safety and sign validation |

[Hardware integration and test mode](docs/HARDWARE_INTEGRATION.md) · [Manufacturer product documentation](https://www.hlktech.net/index.php?cateid=768&id=1219)

## Evidence and provenance

| Classification | What it identifies |
| --- | --- |
| `RESEARCH_REFERENCE` | Published national, international or technical reference material |
| `SIMULATED_TELEMETRY` | Generated fleet, road, radar, solar or other scenario inputs |
| `LIVE_HARDWARE` | Accepted readings from the configured instrument or gateway |
| `VIDEO_INFERENCE` | Calculated observations from video. The optical exercise separately labels its synthetic inputs |
| `HUMAN_VERIFIED` | Recorded operator findings or review actions |
| `OPEN_MAP_REFERENCE` | Attributed or locally supplied road linework |

The reassessment engine uses exposure, conflict indicators, radar speed, visibility and curves with default weights of **20, 25, 25, 18 and 12**. It normalizes the score over available weighted inputs. **Coverage** measures the share of configured weight represented by available inputs. **Confidence** is a separate bounded indicator based on coverage and evidence sample support. Historical scenario assessments can retain their original scoring model. Scores indicate screening priority. Before-and-after comparisons depend on traffic conditions, matched windows and field calibration. [Data dictionary and research sources](docs/DATA_PROVENANCE.md) · [Risk and impact methodology](docs/AI_METHODOLOGY.md)

Scenario seeds reproduce observations and telemetry for a given generator version. Each run has its own history and supports review without overwriting other runs. Generated speed response assumptions support workflow exploration. They provide no measured treatment effect.

## Run locally on Windows

Prerequisites are Python **3.11+**, Git, and a supported Node.js release with npm. Use Node **20.19+** on 20.x, **22.13+** on 22.x, or **24+**.

```powershell
git clone https://github.com/itsdhruvvarshney/civiq-guard.git
Set-Location civiq-guard
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd ci --prefix frontend
npm.cmd run build --prefix frontend
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open the local application and create the first operator account. Startup creates the SQLite database, checks the schema and loads the reference scenario and research metadata. After dependencies are installed and the production bundle is built, the application serves its local maps, evidence, fonts and UI without an internet connection. Publisher links are optional reading. [Local workspace](http://127.0.0.1:8000)

### Explore a reference scenario

For one-click access to an isolated scenario workspace, use the existing launcher flag. Select **Enter Platform**, then use **Explore the Workflow** in the workspace toolbar.

```powershell
.\.venv\Scripts\python.exe run.py --jury
```

Use `--port 8010` if the default port is occupied. In either workspace, use **Scenario analysis** to generate a run from a known seed or load a saved run. The CLI also supports explicit seeding with `python -m backend.seed --seed 428`. [Walkthrough guide](docs/DEMO_GUIDE.md)

### Configure optional hardware or inference

Set the appropriate shell variables from the root environment example before starting the private workspace. `CIVIQ_DATA_DIR` controls the local database and evidence directory. `CIVIQ_SERIAL_PORT`, `CIVIQ_SERIAL_INTERFACE` and `CIVIQ_SERIAL_BAUD` select the transport. Confirm the instrument's ASCII format and km/h output before setting `CIVIQ_RADAR_UNITS=km/h`. Install compatible pyserial for physical serial access. Local inference uses compatible ultralytics and lap packages with approved weights at `models/yolov8n.pt`. [Environment example](.env.example) · [Hardware commissioning details](docs/HARDWARE_INTEGRATION.md)

For cloud evaluation, follow the [free deployment guide](docs/FREE_DEPLOYMENT.md).

## Testing and operating limits

The Prompt 3 release report records **34 passing backend tests**, ESLint, strict TypeScript, the production Vite build, Ruff and dependency checks. Both private and isolated scenario browser suites ran with outbound requests blocked. They exercised all 13 private routes and workflows including audit processing, assessment, intervention completion, telemetry and reports. Approved Windows test runs exited with code 0. [Release test report and reproduction instructions](docs/TEST_REPORT.md)

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\ruff.exe check backend tests run.py
npm.cmd run lint --prefix frontend
npm.cmd run typecheck --prefix frontend
npm.cmd run build --prefix frontend
```

Full YOLOv8n and ByteTrack inference depends on optional local packages and weights. Physical radar, ESP32, solar equipment and signs require bench testing. Field calibration and treatment-effect validation remain pending. Manual SOS stays in the local review queue, and external emergency dispatch remains unimplemented. Offline operation has been exercised after installation. A fresh fully air-gapped installation remains unverified.

## Repository layout

```text
civiq-guard/
├── backend/              FastAPI, local persistence, evidence, analysis and hardware services
├── data/
│   ├── geometry/         Illustrative road corridor GeoJSON
│   └── references.json   Structured publisher citations
├── docs/                 Architecture, methodology, API contracts, test report and screenshots
├── frontend/
│   └── src/              React application, Leaflet layers, workflows and shared UI
├── models/               Location for locally provisioned optional model weights
├── tests/                Backend tests and offline browser harness
├── requirements.txt      Python runtime dependencies
├── requirements-dev.txt  Test and lint dependencies
└── run.py                Local development and isolated workspace launcher
```

## Team and acknowledgements

Development credits follow the [repository contributor history](https://github.com/itsdhruvvarshney/civiq-guard/graphs/contributors). The project cites public research from MoRTH and WHO, technical documentation from Shenzhen Hi-Link Electronic, and the open-source tools listed in the architecture.
