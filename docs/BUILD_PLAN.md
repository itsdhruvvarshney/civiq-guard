# Implementation checklist and handoff

## Starting point

The existing repository contained an unauthenticated FastAPI prototype, SQLAlchemy helpers and five primary tables, six fixed segment fixtures, one large JSX page switch, a monolithic style sheet, tests, a Vite lockfile and a local launcher. The original checkout passed its 13 API and engine tests. Its main constraints were the global fixture seed, one data scope, remote fonts and tiles, no repeatable history and an empty impact view. Direct inspection confirmed that the frontend and backend agreed on their original import names.

## Stage 1 delivered

- [x] Work in the existing application. Keep legacy API families, weighted score, local bend engine, OpenCV clip metrics, optional local object tracking, SOS exercise, plan cost editing, CSV and browser print.
- [x] SQLite schema with run-scoped foreign keys, timestamps, active pointer, references, vehicle passes, audits, detections, processing jobs, evidence metadata, risk inputs, devices, verification, operator reviews, alerts, settings and a separate serial sample table. Initialise automatically. Keep previous databases separate.
- [x] Local operator setup, login, logout, expiring sessions, same-origin checks, structured timings, validation feedback, type-checked React pages and a generated snapshot contract.
- [x] Deterministic generator, seed selection, historic run activation and a non-destructive reset. Separate generated class counts, untrusted screening indicators, local clip inference, decisions and hardware diagnostics.
- [x] Local corridor, GPS observation layer, switchable priority, pass and device layers, imported reference-road screening history and segment evidence drawers.
- [x] Twelve routes spanning scan, analysis, ranking, planning, node supervision, historical comparison, SOS review, research, reports and settings. Local login and scenario controls work independently of field connections.
- [x] Manual review of generated flags, ranked evidence, solar speed-feedback plans, INR estimates and operator decision history.
- [x] Simulated survey and feedback modes, raw speed samples, warning logic, battery and generation history, health, matched record links, distribution bins, P85, threshold shares and before/after flags. Changes to planning records cannot create historical outcomes.
- [x] Local upload and persisted OpenCV metrics, optional detector diagnostics, simulated metadata fallback. No automatic clip-to-GPS matching. Optional manual serial capture with frame validation. No live device or emergency service required.
- [x] Cached publisher metadata, structured national statistics, limitations, decision notes, priority export and printable summary.
- [x] Isolated API tests, frontend type-check and production build. Browser regression script blocks external origins, exercises the production loopback server and checks the persisted workspace after re-opening SQLite.

## Original Stage 2 planning notes

The following items describe the original Stage 1 handoff. See the Stage 2 development and verification record below for current status.

1. **Fleet collection.** Connect authorised outward cameras, real operator vehicle enrolment, timestamped GPS tracks, clock-drift estimation, accuracy and direction, pass boundaries, data gaps, buffered reconnection, assignment to segments, duplicate suppression and event-triggered extraction.
2. **Clip intelligence.** Install offline tracking dependencies and approved weights on target hardware. Benchmark detection by class, illumination and camera; annotate an independent local dataset. Add privacy redaction, road masks, event timestamps, evidence crops, trajectory links, track fragmentation analysis and clip-specific review. Evaluate actual conflicts, animals, vulnerable users and glare. Separate tracker output from verified traffic conflicts.
3. **GIS.** Acquire local, redistributable, surveyed linework and network metadata. Add optional OSMnx import from local extracts, link direction, snapping, positional uncertainty, vehicle-route matching, radius validation, superelevation and visibility surveys. Keep historical illustrative geometry intact.
4. **Scoring.** Add observation-denominator calibration, repeat pass independence, evidence decay, exposure matching, coverage gaps, contradiction handling, configurable weight versions, audit history for recalculation and rank sensitivity. Require reviewed GPS, video and field inputs before any non-demo priorities.
5. **Deployment.** Validate the exact module revision and wire protocol. Implement and test UART/RS485 firmware, actual solar and battery acquisition, installation angles, timestamps, hardware identifiers, power budgets, fault and disconnect recovery, signage logic, duplicate packet handling and speed calibration. Bind commissioned devices to surveyed segments under explicit live provenance.
6. **Interventions.** Extend the existing single-node proposal workflow to multiple treatments and work orders, vendor and authority records, sign-off, site visits, installation and maintenance evidence. Associate effective times, thresholds and devices with deployments instead of scenario windows.
7. **Verification.** Collect actual pre/post and comparator series under equivalent traffic, light and weather. Adjust for sampling changes, seasonal effects, traffic displacement, device uptime and regression to the mean. Add uncertainty intervals, independent validation and a documented interpretation policy.
8. **Alerts and SOS.** Complete trained reviewer escalation, false-alert analysis, duplicate handling and jurisdiction-specific permissions. Keep emergency connections disabled until an authorised integration is commissioned and tested.
9. **Operations and privacy.** Define account recovery, permissions for multiple operators, retention, deletion and redaction of authorised evidence, database backup/restore, migrations for older fixture databases, job cancellation and recovery, bounded history pagination, accessible keyboard testing and target-machine profiling. The current local session and SQLite boundary suit a single-machine demonstration.
10. **Delivery.** Validate disconnected installation from an approved OS-specific dependency cache, optional model packages and model licensing. Validate hardware and detector performance on the target machine. Run the saved offline regression after every demo build. Keep any national-source revisions and local readings separate.

## Validation record

Executed on Windows with Python 3.12, Node 22 and Chromium. The test database is temporary. Backend tests exercise the original engine and API assertions plus setup, sign-in, logout, persistence, replay, related window aggregates, stale scenarios, segment isolation, geometry, operator history, uploads, failure modes, gateway parsing, proposal creation and validation. Frontend compilation runs strict TypeScript and Vite. The browser test exercises desktop and narrow navigation, selection, simulation, reload, import, upload, analysis, edits, SOS, report downloads, sign-out and sign-in. Production has local system fonts and bundled linework. External requests are blocked in the test browser and non-loopback Python connection attempts fail the run. The host's network settings remain under operator control.

The OpenCV test clip is synthetic and generated in temporary storage. Missing local model and serial setup exercise the diagnostics. A connected board, production video model, live GPS feed, camera installation, notification dispatch and field effectiveness are outside the verified results.


### Reproduce the offline check

The browser regression runner consumes the production bundle and an installed Node Playwright module. A Windows example from the repository root follows. Initial package installation uses an available package source. Set CHROME_BIN to the local browser path. The demo itself needs none of these test-only tools.

~~~powershell
npm.cmd install --prefix .venv/browser --no-save playwright
$env:NODE_PATH=(Resolve-Path .venv/browser/node_modules).Path
$env:CHROME_BIN='C:/Program Files/Google/Chrome/Application/chrome.exe'
.\.venv\Scripts\python.exe tests/offline.py
~~~

The harness rejects requests leaving the test origin. It checks desktop at 1440 × 960 and narrow layout at 390 × 850. The OS network adapter was left enabled. A physical air-gap and a clean disconnected installer remain separate acceptance checks. A deprecation warning from Starlette TestClient concerns its HTTP client adapter. The application makes no test-client calls at runtime.

## Stage 2 development and verification

| Area | Implemented in the local workspace | Remaining validation or scope |
| --- | --- | --- |
| Accounts | Existing local login, logout and expiring sessions, four server-side roles, profiles, password changes, administrator account and role management, isolated jury access | Account recovery and deployment beyond loopback |
| Command centre and map | Record-backed metrics, category, corridor, source and period filters, offline Leaflet linework, overlay counts, GPS tracks, segment evidence, global search and quick actions | Full-network datasets, field attribution and production pagination |
| Fleet and clip intake | Vehicle registry, queued clips, timestamped CSV and GPX, bounded interpolation, segment association, job progress, evidence controls and restart recovery | Camera and GPS hardware, clock drift compensation, large workloads |
| Three screening engines | Local OpenCV metrics, optional YOLOv8n and ByteTrack, conflict candidates and Menger curvature on GeoJSON | Execute YOLO against installed weights and approved clips, model and geometrics field validation, optional OSMnx acquisition |
| Risk and review | Versioned risk revisions, configurable weights, source-specific input, confidence, coverage, freshness, missing evidence, event decision history | Calibration, sensitivity testing and larger samples for the empirical top-5% shortlist |
| Devices and speed | Registry, gateway JSON, native ASCII decoder, optional serial monitor, raw diagnostics, speed distributions, thresholds, software warning state and power budget | Physical UART/RS485, board calibration, firmware deployment, real solar/BMS and sign-controller commissioning |
| Simulator | Seeded run history, explicit replay, start/pause/stop, injected speeds, simulated disconnect and reconnect, radar and solar histories | New field measurement profiles and sensor calibration |
| Deployment and impact | Eight proposal categories, assignments, cost, status, field notes, completion snapshots and custom pre/post windows | Separate formal work orders, before/after field evidence and matched-condition impact evaluation |
| Alerts | Manual SOS, practice and private local reports, location, acknowledgement, resolution and event review | Emergency dispatch integration requires authorised commissioning |
| Reporting and research | Six CSV/PDF families, verified publisher metrics and the radar protocol extract in local data | PDF uses standard Latin fonts. Offline installation from a dependency bundle remains untested |

The browser runner blocks external browser requests and non-loopback Python connections. The production build bundles the frontend libraries and map linework. Package installation and optional weight provisioning are prior steps. See the API contracts for routes and hardware configuration.

The Stage 2 verification covers private and jury browser modes, production TypeScript and Vite, API and engine tests, a real local OpenCV MP4 fixture, a software serial stream, both download formats and migration of an unmodified Stage 1 SQLite database in a temporary directory. The operating system remained online. The browser and Python harness rejected non-loopback requests. Detector weights and a physical board were unavailable.
