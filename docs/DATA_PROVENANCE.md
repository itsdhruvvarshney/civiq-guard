# Evidence and data provenance

The application supports six provenance values. The source column describes how an observation entered the system. A human decision retains its own review row. Review status never promotes a simulation to live evidence.

| Category | Usage | Boundaries |
| --- | --- | --- |
| RESEARCH_REFERENCE | Local national, global, engineering and manufacturer records | Available across all runs, excluded from corridor calculations |
| SIMULATED_TELEMETRY | Bundled corridor, passes, illustrative clips, classifications, risk, node histories, estimates, before/after records, SOS exercises | One run per record. No official crash sites or measured energy figures |
| LIVE_HARDWARE | Explicit serial capture from a configured physical gateway | Machine-level diagnostics, outside run scores, map, speed charts and outcomes |
| VIDEO_INFERENCE | Operator uploads, processing and local clip results | File and job status distinguish an upload from completed inference. No automatic scenario linkage |
| HUMAN_VERIFIED | Operator decisions on simulation records | Includes confirmations, dismissals and plan or queue edits. No independent verification of a real location |
| OPEN_MAP_REFERENCE | Local reference-line import and geometric screening | Unverified user-supplied geometry. Only linework is used. No survey authority or automatic segment match |

## Offline reference library

The four cited sources were retrieved and checked during development. The distributable extract is [data/references.json](../data/references.json). SQLite imports it locally. URLs identify the evidence. Viewing the reference centre, searching records and reading the values or limitations makes no remote request. Full third-party manuals, PDF scans and publisher page assets are outside this distribution.

| Record | Locator and checks |
| --- | --- |
| [MoRTH · Road Accidents in India 2024](https://morth.gov.in/backend/documents/uploaded/Road%20Accidents%20in%20India%20-%202024.pdf#page=28) | Executive summary, paragraphs 2–3 and Table 2.1. India, calendar year 2024. Police reports give 487,707 accidents, 177,175 fatalities and 471,441 injured people. National Highways including expressways account for 31.0% of all reported accidents and 36.6% of all fatalities. Each percentage uses its own national denominator. The publication title uses the reporting year. |
| [WHO · Road traffic injuries](https://www.who.int/en/news-room/fact-sheets/detail/road-traffic-injuries) | Key facts. Worldwide annual context, rounded and edition-dependent. |
| [WHO-hosted Speed management manual](https://cdn.who.int/media/docs/default-source/documents/health-topics/road-traffic-injuries/3146-wbk-speed-mgmt-2nd-edition-131023-electronic.pdf#page=42) | GRSP / IFRC, 2023, second edition. Section on the 85th percentile. The dashboard reports distribution statistics. A sample percentile cannot set a safe speed in isolation. |
| [Hi-Link vehicle velocity radar](https://www.hlktech.net/index.php?cateid=768&id=1219) | Model HLK-LD2415H, product introduction and features. Nominal frequency 24.125 GHz. The product page does not give a publication date, stored as null. Module specifications are distinct from tested installation performance. |

## Interpretation rules

- Corridor coordinates and context are authored illustrations. A road label, simulated GPS point or map colour carries no official blackspot designation. GPS repeats may overlap. Imported GeoJSON is stored independently from seeded risk geometry.
- Scenario class counts are synthetically generated per pass. Video visibility metrics come from local file samples. Model detections, when configured, are per-frame counts. A track ID is clip-local. No uploaded clip changes the seeded score or impact report.
- The simulator records its own speed threshold, feedback periods, battery and solar history. It uses explicit assumptions. Device readings and uploaded clips remain independently labelled. Local review actions concern scenario records.
- SOS creates a local exercise and a local review entry. The legacy POST response includes a local-only source message for existing callers and a separate provenance value. Subsequent records expose the category. No dispatch, automatic fines, enforcement or emergency notification is performed.
- Changing a seed creates a new run. Reset creates a new baseline. Historical data remains available, including prior review status, interventions, video jobs and alerts. Repeated scenarios share the research library and physical gateway diagnostics.
- To revise a citation, verify the publisher, edition, table or section, units and denominator. Update the local JSON, retain the original source URL in change history and run the contract and reference tests. Keep alternate editions distinguishable by title.
