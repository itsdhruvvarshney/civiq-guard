# Local HTTP contracts

Use the same loopback origin as the browser. All paths below begin with /api. JSON is the default. The locally generated /openapi.json describes request validation. Vite proxies /api to port 8000. Production uses the FastAPI static mount and hash routes.

## Access

- GET /health returns optional detector requirements, gateway diagnostics and disconnected integration flags.
- GET /auth/session returns name (nullable) and setup. POST /auth/setup creates the single operator on first use. POST /auth/login checks the same name and password. Both accept a JSON object containing name and password. Names allow 2–40 ASCII letters, digits, underscores, full stops or hyphens. Passwords require 8–128 characters. DELETE /auth/session invalidates the current session.
- The operator cookie expires after eight hours. Use the same browser origin. All business endpoints require the cookie. The browser sends X-Run-Id with writes. A CSV link uses ?run_id= for the same guard. A conflict requires refreshing the workspace.
- Errors return detail as a message or validation entries. 401 requires login. 403 indicates a different request origin. 404 covers missing or out-of-run records. 409 covers stale runs, unavailable integrations or duplicate proposals. 413 and 415 cover file constraints. 422 covers invalid input or failed processing. API responses use no-store.

## Snapshot and generation

GET /dashboard returns active, weights and health, plus the typed collections in frontend/src/contracts.ts. Snapshot and per-record views are derived from backend/dashboard.py. The source enum is part of the generated schema. SQLAlchemy filters scoped records. The hardware array contains up to 20 independent machine-level diagnostics. The research library and scenario list are global. No password, token or upload storage key is returned in the dashboard.

| Method and path | Request | Effect |
| --- | --- | --- |
| POST /simulations | {} or {"seed":831} | Generate and select a new run. Seed range 0–2147483647 |
| POST /simulations/reset | Empty | New default seed 2415, previous runs retained |
| POST /simulations/{id}/activate | Empty | Set the active run, including prior edits |
| GET /overview, /segments, /segments/{id}, /events?limit=50 | — | Run summary, sorted priorities, detail and events |
| PATCH /events/{id} | {"decision":"CONFIRMED"} or {"decision":"DISMISSED"} | Add an attributed review, preserve event source |
| POST /risk/score | hazard, visibility, geometry, exposure, local_evidence, confidence as numbers in [0,100] | Return weighted priority, review band and confidence separately |
| POST /geometry/screen | Feature or FeatureCollection with LineString or MultiLineString in WGS84 | Validate linework, save a separate screening result and flag candidate radii below 120 m |
| GET /reports/summary | — | Active overview and grouped event counts |
| GET /reports/export.csv | Optional run_id | Download the ranked segment report including source, run and geometry status |

## Clips

GET /audits returns this run's audit history. POST /audits/upload accepts multipart field file, up to 250 MiB. MP4, AVI, MOV, MKV and WebM are accepted by extension and decoded at processing time. Uploaded files are UUID-named. Simulated assets are metadata only.

POST /audits/{id}/analyse measures OpenCV photometric indicators. POST /audits/{id}/detect runs the optional local detector and ByteTrack. Responses include audit ID, filename, status and result. Each attempt produces a processing job when execution starts. Missing weights or required tracking packages produce a 409 diagnostic. Decode failure returns 422 and records failure. The optional detection step and OpenCV indicators can coexist. GET /uploads/{stored_filename} serves only an asset known to the current run. Clip metadata appears under VIDEO_INFERENCE. No measurement exists until the corresponding engine completes.

## Plans, review and SOS

- GET /interventions lists the run's plans. POST /interventions accepts segment_id, quantity and unit_cost_inr. The UI proposes one plan per category and segment and estimates total INR as quantity × unit cost. PATCH /interventions/{id} accepts one or more of quantity, unit_cost_inr and status. The flow includes PROPOSED, AWAITING FIELD VERIFICATION, APPROVED, DEPLOYED and REJECTED. Plan edits leave trial telemetry and verification windows intact.
- GET /incidents lists the local queue. POST /incidents/sos accepts segment_id, severity, location_label and details. PATCH /incidents/{id} accepts status. Queue values include PENDING REVIEW, VERIFIED, FALSE ALERT and CLOSED. All SOS exercises stay local. A review records user, target, decision, timestamp and provenance. The human decision changes the queue status.
- The speed comparison, radar, power, vehicle, observation, job, reference and settings pages use GET /dashboard. Charts aggregate those same run-scoped records. The older printable summary is retained. The Stage 2 export route downloads a paginated PDF.

## Optional serial gateway

POST /gateway/sample reads one line from the configured physical serial port with a two-second timeout and a 512-byte limit. This path expects decoded UTF-8 JSON followed by a newline from a trusted gateway. The following example illustrates the contract. It is excluded from seeding and telemetry.

~~~json
{"device": "N01", "model": "HLK-LD2415H", "speed_kmh": 41, "watts": 8.5, "battery_pct": 72}
~~~

Configure CIVIQ_SERIAL_PORT, CIVIQ_SERIAL_INTERFACE (UART or RS485) and CIVIQ_SERIAL_BAUD (default 115200) in the process environment. Use an appropriate serial adapter and install pyserial in advance. The application reads a frame on demand. It stores validated captures as LIVE_HARDWARE and keeps them isolated from scenario scores. The gateway must decode device-specific frames, integrate power sensors, identify its model and supply calibrated units. Physical tests, the vendor binary decoder, continuous acquisition and writing to a sign controller are pending. No background deployment or SOS dispatch starts when a gateway connects.

## Stage 2 endpoints

All operational routes require a session. Use the active run or include its ID in the X-Run-Id header. CSV and PDF links also accept the run_id query parameter. FastAPI serves the complete runtime OpenAPI document at /openapi.json.

| Method | Path | Contract |
| --- | --- | --- |
| GET / DELETE | /api/auth/session | Current profile or sign out |
| POST | /api/auth/setup, /api/auth/login, /api/auth/demo | Credentials or isolated one-click jury access |
| PATCH | /api/account/profile, /api/account/password | Display name and password changes |
| GET / POST | /api/account/users | List or create operators |
| PATCH | /api/account/users/{name} | Change role with last-administrator protection |
| GET | /api/dashboard | Typed active-run operational snapshot |
| POST / PUT | /api/fleet, /api/fleet/{id} | Create or edit a vehicle |
| POST | /api/audits/submit | Multipart file, optional gps, name, vehicle_id, corridor, captured_at, sample_fps, cutoff, retention_days and redact |
| GET | /api/audits/{id}/track, /api/audits/{id}/video | Persisted track or protected original clip |
| GET | /api/evidence/{id}/image | Protected derived JPEG |
| DELETE | /api/audits/{id}/evidence | Remove original clip, GPS and derived files |
| POST | /api/geometry/roads | Attributed GeoJSON road import |
| POST | /api/risk/{segment_id}/reassess | Weighted risk revision. Weights are optional per component |
| PATCH | /api/risk/{segment_id}/threshold?value=50 | Set operational speed threshold in km/h |
| POST / PUT | /api/devices, /api/devices/{id} | Register or edit nodes |
| POST | /api/devices/{id}/simulation | Start, Pause, Stop, Disconnect, Reconnect or Inject. Inject takes speed in km/h |
| GET | /api/devices/{id}/diagnostics | Recent normalized readings and captured bytes |
| GET | /api/devices/{id}/warning | Read-only software state for a future sign controller. Stale physical readings return Unavailable. |
| POST | /api/gateway/telemetry | Store a validated physical gateway packet |
| POST | /api/gateway/devices/{id}/read | Capture one serial reading |
| GET / POST | /api/gateway/devices/{id}/connection | Monitor status, Connect or Disconnect |
| POST / PATCH | /api/interventions, /api/interventions/{id} | Propose or update an engineering intervention |
| POST | /api/impact/{segment_id}/compare | Compare consecutive periods using before_start, boundary and after_end |
| PATCH | /api/events/{id} | CONFIRMED, DISMISSED, FLAGGED or ASSIGNED with notes and assignee |
| POST / PATCH | /api/incidents/sos, /api/incidents/{id} | File or update a local alert |
| POST | /api/simulations, /api/simulations/reset, /api/simulations/{id}/activate | Generate, reset or activate a scenario |
| GET | /api/reports/{assessment,audit,speed,device,intervention,impact}/{csv,pdf} | Download a report with per-row provenance |

The gateway requires device_id and a timestamp with an explicit UTC offset. The optional fields are radar_speed_kmh, vehicle_present, battery_voltage_v, battery_soc_pct, solar_power_w, load_power_w, temperature_c, signal_strength_dbm, uptime_seconds, firmware_version and direction. Device IDs must match a registered physical node in the active run. Duplicate, out-of-order and future timestamps are rejected. Readings remain distinct from estimated power budgets. The serial JSON path accepts the same contract, as one UTF-8 newline-terminated object per message.

Set CIVIQ_SERIAL_PORT, CIVIQ_SERIAL_INTERFACE and CIVIQ_SERIAL_BAUD for an installed transport. For native HLK ASCII use 9600 baud and set CIVIQ_RADAR_UNITS=km/h after confirming the instrument configuration. A single serial monitor owns the port while connected. Install pyserial ahead of time. The older /api/gateway/sample route remains available for its original diagnostic envelope.

## Release routes and validation

- POST /api/audits/demo generates or returns the active jury scenario's synthetic optical exercise and queues OpenCV processing. Original footage is accepted through the private audit form.
- POST /api/audits/{id}/retry requeues a failed queued audit whose original clip is present. Its cutoff, sample FPS, privacy settings and GPS remain associated with the audit.
- The evidence routes reject path aliases and symbolic links. Viewer accounts cannot open original clips or unredacted derived frames.
- Identical SOS submissions by the same operator within 60 seconds return the existing open alert. The queue and its review history remain local.
- Building a deployment or completing a plan requires approval. Completed and rejected plans are terminal in this interface.
