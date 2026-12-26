# Release test report

## Executed release gates

Windows, Python 3.12.10, Node 22.19.0 and installed Chrome. The final backend suite contains 34 tests. Both network-blocked browser suites exercised the production bundle. Ruff, ESLint, strict TypeScript with unused-symbol checks, the Vite build and Python dependency consistency were run. A temporary Stage 2 database preserved its active scenario and all 80 seeded audit IDs after migration, with a default visibility cutoff on the existing rows. The new seed command also produced and activated a distinct run in a temporary database. The jury launcher served both the isolated demo API and built HTML on an alternate loopback port.

## Acceptance matrix

| Status | Capability | Evidence |
| --- | --- | --- |
| PASS | Startup, schema, seed, session and permissions | Private and jury API startup against disposable SQLite files. Explicit seed generation, account setup, logout, invalid login, session expiration and Viewer evidence access checks |
| PASS | Scan Wide | Private browser upload of an authored video and CSV. OpenCV worker completion, evidence image and GPS layer. Jury optical fixture runs through the same processor with synthetic provenance |
| PASS | Analyse and prioritise | Automated photometry, GPS, curvature, tracker filtering and candidate tests. Browser evidence, map layers, reassessment and event decisions |
| PASS | Deploy Narrow and Verify | Browser proposal, assignment, approval, completion and period comparison. Stored completion and event review checks |
| PASS | Hardware simulation | Browser node registration, start, injected speed warning, power data, disconnect and reconnect. JSON, native serial and monitoring tested with fixtures in the backend suite |
| PASS | Scenario history, SOS and reports | Second distinct seeded scenario, refresh, selected run persistence, duplicate SOS control, attribution and CSV/PDF downloads |
| PASS | Offline runtime and responsive routes | Browser requests outside the loopback origin are rejected, Python non-loopback socket connections fail, all 13 private routes load at desktop and mobile sizes |
| PARTIAL | Real YOLOv8n/ByteTrack inference | The code, model diagnostics and output filtering were exercised. Approved weights and detector packages were unavailable for a full inference run |
| PARTIAL | Physical gateway and sign control | Protocol, software adapter and simulator verified. UART/RS485 board, ESP32 firmware, solar/BMS instrumentation and a controller need physical acceptance tests |
| NOT IMPLEMENTED | External emergency dispatch | Manual SOS is a local queue. Dispatch integration requires an authorised partner and deployment |
| BLOCKED | Field validity and clean air-gapped installation | Independent field recordings and calibration data were unavailable. A fresh install with an offline dependency cache was outside the verified environment |

## Reproduce

1. Install requirements-dev.txt and use npm ci in frontend.
2. Run `python -m pytest -q`, `ruff check backend tests run.py`, `npm run lint --prefix frontend`, `npm run typecheck --prefix frontend` and `npm run build --prefix frontend`.
3. Install the test-only Playwright module where Node can resolve it and use an installed Chromium or Chrome executable. The examples use a separate test dependency cache.

~~~powershell
npm install --prefix .venv/browser --no-save playwright
$env:NODE_PATH=(Resolve-Path .venv/browser/node_modules).Path
$env:CHROME_BIN='C:/Program Files/Google/Chrome/Application/chrome.exe'
python tests/offline.py
$env:CIVIQ_JURY_DEMO='1'
python tests/offline.py
Remove-Item Env:CIVIQ_JURY_DEMO
~~~

Set TEST_SCREENSHOTS to an existing output directory to capture command centre, map and device screenshots in the jury run. The browser tests create their own local media and temporary database. They never use the operator database. The operating-system network adapter stayed active.

## Defects addressed

| Severity | Finding | Resolution |
| --- | --- | --- |
| High | Read-only operators could download original footage and unredacted derived evidence | Original and unredacted evidence now require an eligible local role. File resolution checks constrain access to the evidence store |
| High | Shutdown could abandon a recovery thread still using SQLite | Shutdown now signals both loops and drains in-flight work. The regression test blocks recovery and confirms the server waits |
| High | Failed queued jobs had no in-place recovery and a legacy analysis held the writer transaction while decoding | Added retry from the same original files and settings. Legacy jobs persist their state before decoding, and startup recovers interrupted processing |
| High | The jury could view video metadata but could not run the local analysis | Added an offline synthetic optical test clip with a dedicated action and simulated GPS attribution |
| Medium | Simulator speed was rounded before storage | Fractional readings retain precision so saved speed and warning agree at the threshold |
| Medium | Consecutive SOS submissions duplicated the same local event | Identical open submissions by the same operator within 60 seconds share one alert and review record |
| Medium | A proposed intervention could be completed directly and a terminal state reopened | Completion and deployment require approval. Completed and rejected plans keep terminal status |
| Medium | Incomplete or malformed detector boxes could create spurious candidates | Added field, confidence and geometry checks. Repeated boxes with a single tracker ID cannot form a pair |
| Medium | Map deep links could leave the previous detail selected | Route state now tracks path and query. GPS trace popups derive their source from stored points |
| Low | Scores wrapped in the map detail panel and the default metric omitted completed simulation audits | Fixed score formatting and completed-audit totals. Added a non-modal jury walkthrough |

The seed-281 dashboard fixture returned about 378 KB for eight roads and 753 speed records. Five warm TestClient reads ran between 62 and 125 ms on the development machine. This was a local smoke measurement. Field-scale archive growth, concurrent workload and long-running device retention remain operational limits.

Some sandboxed Windows test processes returned 0xC0000008 after reporting all assertions passed. A run outside the sandbox reached exit code 0. The shutdown regression independently verifies that the server waits for in-flight recovery. The Python test client emitted a Starlette HTTPX adapter deprecation warning. The npm advisory scan found zero known advisories in the installed frontend lock at the time of verification. Python package dependency consistency passed via pip check.

## Product presentation regression

The presentation refresh started from f137b22 with a clean worktree. The baseline and final backend runs each reported 34 passing assertions. The sandboxed baseline returned a nonzero exit after its summary, consistent with the Windows test issue documented above. The final backend run outside the sandbox returned exit code 0.

The browser regression covers the entry and private sign-in, all 13 routes at desktop size, route overflow at 820 px and 390 px, the 12-step workflow guide including skip and reopen, rapid map zoom/reset and navigation, scenario hardware, intervention completion and CSV/PDF downloads. Both workspaces use local resources in the test, and outbound requests remain blocked. Six screenshots in the root README were captured from the running application.
