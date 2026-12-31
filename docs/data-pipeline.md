# QueueLens Phase 2 — event data contract and analytics

## Data flow
Queue mutation -> transactionally committed SQLite state + ordered event -> manager-only revision-pinned pages -> validation -> deterministic point-in-time replay -> dashboard, CSV and JSON snapshot -> offline replay CLI -> later model training.

No paid API, external service, scheduler, model training or separate database was added. The browser handles bounded analytics, avoiding heavyweight computation in the Worker. The same pure transformation module (src/analytics.mjs) runs in Chromium and Node. A source snapshot contains the complete event prefix, workspace identifier, provenance, fixed revision and UTC capture time.

## Versioned event contract
Unique key: (workspace_id, revision); revisions start at 1, contiguous within one workspace. Event fields:
- revision, schema_version, type, actor (role only), ticket, counter, service, at (UTC ISO timestamp), detail (JSON for v2 configuration or JOIN).
- dataset_kind = LOCAL_DEMO, workspace_id included as export metadata. IDs and timestamps are metadata/grouping keys, not necessarily suitable model features.
- CONFIG_SNAPSHOT captures the initial service/counter configuration and accepting flag. SERVICE_CONFIG, COUNTER_CONFIG, COUNTER_OPEN, INTAKE capture full current configuration (services, durations, targets, compatibility and availability).
- JOIN carries VIRTUAL/WALK_IN; CALL, START, COMPLETE, CANCEL, NO_SHOW carry ticket/service/counter IDs. No guest/session capability tokens or credential hashes are exported.
- Phase 1B historical events are preserved as schema v1. A single CONFIG_SNAPSHOT is appended at migration time; no historical configuration is invented. Old completed tickets still contribute to historical metrics, but joins before known configuration do not qualify for point-in-time model features. The migration is idempotent.

GET /api/w/:workspace/events requires manager bearer auth. after defaults to 0, until defaults to current revision. Page size at most 500; next points to final returned revision, done indicates exact high-water mark. Subsequent pages must pin until to the first response. The client uses the first page's as_of; new events do not enter the captured revision prefix. The worker rejects invalid cursors and non-manager access. Browser and CLI intentionally cap replay at 20,000 records per snapshot. Do not use this local-demo design for large production history without partitioned exports, checkpointing and streaming transforms.

## Data quality
- Exact duplicate revisions can be deduplicated; conflicting duplicates, missing revisions, invalid schema or event type, non-UTC/non-monotonic timestamps, invalid joins/assignments or illegal ticket lifecycle transitions fail the report instead of silently producing metrics.
- A v1 event cannot supply undocumented historical configuration. Count excluded rows. Missing start -> no wait label; canceled/no-show or ongoing waiting tickets are not assigned zero labels.
- Data quality counts are exposed in dashboard + report. Data is workspace-local and operational in the demo; not proof of adoption or accuracy in physical businesses.
- CSV fields are quoted and formula-like user strings are prefixed to mitigate spreadsheet formula injection.

## Metric semantics (selected trailing UTC 24h, 7d or 30d window)
| Metric | Definition |
|---|---|
| Arrivals | JOIN event time inside window |
| Started and completed | START or COMPLETE event time inside window (possibly joined earlier) |
| Wait | START timestamp - JOIN timestamp; average, nearest-rank median and P90; started cohort |
| Service duration | COMPLETE timestamp - START timestamp; completed cohort only |
| Target attainment | share of started tickets with known join-time target meeting that target |
| Cancelled / no-show | terminal event date inside window |
| Pre-service exit proxy | cancellation/no-show before service start among join-window tickets with known pre-service disposition; denominator = started or pre-service exited by capture; unresolved joins excluded |
| Counter utilization | clipped IN_SERVICE duration while enabled / known enabled duration in the window; CALLED reservation separately measured; unavailable when no positive known exposure |
| Arrival demand | accepted joins only; real latent demand while closed is not observable |

Enabled time is app-recorded availability, not verified staffing attendance. Pre-service exits are not a confirmed reason for customer abandonment. Near-zero QA durations are real test execution times, not legitimate service performance estimates. A time window prior to the first configuration snapshot cannot supply historical exposure.

## Export files
- events.csv: all events in frozen snapshot, not filtered by selected window. Raw detail JSON, workspace and provenance included.
- tickets.csv: join cohort of selected window, reconstructed ticket timestamps, status and derived labels where available.
- ml.csv (ETA features): only started join-cohort tickets for which join-time configuration was known; wait_seconds label; label_available_at tells when outcome became observable. Fields: workspace ID, ticket, join revision/time, service ID, source, UTC hour/weekday, total and per-service queue depth, compatible open/idle/busy counts, configured duration and wait target, recent service-specific arrivals/completions in previous 15 minutes, configured-duration baseline, actual wait_seconds label. No actual assigned counter, future service duration, completion status or future configuration in predictors. Metadata/label columns must be excluded from feature matrix; hold out chronologically AND by workspace/scenario during Phase 3. Empty baseline when no compatible counter was open.
- demand.csv: accepted arrival counts per service and fully observed 15-minute UTC bucket; includes zero observed counts while intake and service continuously enabled, excludes partial/closed/unknown coverage. Not a count of blocked or latent arrivals. Short QA sessions may legitimately return header only. Dataset splits must respect time and workspace.
- Replay JSON: exact raw revision snapshot, workspace, provenance and as_of, needed for independent offline recomputation. 
- report.json: offline summary, coverage, service and counter aggregates, and trend.

The feature export is prepared for subsequent training, **not yet a trained model or a validated real-world corpus**. Real training needs enough examples and separate simulation/real provenance. Treat the included examples/local-qa snapshot as a tiny actual local test session (3 issued tickets, 2 completed, 1 no-show), not real-world data. Fixed synthetic test fixtures only validate arithmetic and invariants; they are not training data.

## Reproduce
Manager > Analytics > Refresh data > choose 24h/7d/30d. Download CSVs and Replay JSON. Use the latter:
```
node scripts/replay.mjs examples/local-qa/snapshot.json data/exports 1
```
No Python dependency is required for replay; Python/pandas/scikit-learn can consume the CSVs in Phase 3. Browser and CLI share the same JS transformation. Do not commit actual private workspace exports.

## Verified results (31 Dec 2026)
- Deterministic fixtures: reconciliation of waiting/service times, exit rate, utilization (calculated expected 40% for a known example), baseline feature point-in-time semantics, legacy exclusion, complete demand buckets, gaps/conflicts/lifecycle rejection, CSV formula safety and 501-event paging.
- Actual workerd: manager-only export, no credential exposure, workspace identity, fixed revision in presence of subsequent write, no leakage of later duration changes.
- Chromium: Analytics navigation, 24h filter, CSV download with 2 completed-label rows and complete replay JSON from actual test Workspace; desktop/mobile rendered. Intercepted HTTPS passed through to real Worker, not proof of direct localhost connectivity. Offline CLI reproduced the test snapshot exports (12 events, 2 labeled ETA rows, 0 complete demand buckets).
- Exact Phase 1B worker compatibility: persisted old schema, upgraded in place, preserved historical tickets, only one migration snapshot, new features captured, validated after restart.
- Existing MVP workflow regression passed, including role isolation, lifecycle, scope and persistence.
- No real-world usage, ML accuracy, operational improvement or cloud performance claim.

Phase 2 deliberately does not implement ML training, prediction improvement, real-world data acquisition, forecasts or counter policy optimization. Direct browser-to-localhost and fresh dependency installation remain unresolved environment gates; final production hardening/deployment pending.

