# Phase 3A — Synthetic dataset and prediction baselines

## Scope and provenance
The corpus is **SIMULATED**, not business observations. All arrival, service, patience, staffing, and no-show parameters are illustrative, not estimates from real businesses. The implementation uses Python's standard library (heapq discrete-event calendar, seeded independent random streams) because SimPy was unavailable. No additional runtime packages or services are required. It emits the existing version-2 queue events, then reuses the Phase 2 replay/feature pipeline. The live customer ETA remains the configured-duration heuristic; this is an offline benchmark, not deployed ML.

Five domain templates (food court, bank, university, salon, event centre), three compatible/specialist counters per run, heterogeneous service categories and durations, piecewise-Poisson arrivals, lognormal service and patience, call response delays, no-shows, abandonment, virtual/walk-in joins, drained counter closings, intake pauses. A six-hour observation cutoff preserves unfinished tickets as censored. See manifest.json and simulate.py for actual assumptions. No personal information is generated.

## Reproduce
From the project root, Python 3.12 and Node (no npm packages required for research):
    python research/simulate.py --out data/synthetic-v1
    node research/extract.mjs data/synthetic-v1
    python research/baselines.py --out data/synthetic-v1
    python research/test_simulation.py
    node tests/workload.mjs
    node tests/analytics.mjs

The data directory contains 46 raw JSON snapshots, a manifest including all seeds/parameters and splits, event-derived ticket outcomes, ETA features, demand buckets, per-run summary, per-row baseline predictions, train-only historical median artifacts, metrics and SHA-256 integrity manifest. Regenerate using the same Python/Node versions for byte-level comparability; the seed-based process is deterministic, but RNG implementation and floating point differences across language versions are possible.

## Split design and target definitions
| Split | Independent runs | Joined tickets | Observed ETA labels | Eligible demand buckets |
|---|---:|---:|---:|---:|
| Train | 24 | 2611 | 2380 | 1728 |
| Validation | 8 | 879 | 743 | 576 |
| Test | 14 | 2613 | 2085 | 978 |
| Total | 46 | 6103 | 5208 | 3282 |

22,934 events. Train uses familiar domains with normal/peak runs, validation familiar domains with variable conditions, test familiar domains with surge conditions plus entirely held-out event centre domain. Whole-run and scenario-family separation, unique seeds, train dates strictly before validation dates strictly before test dates. This deliberately stresses distribution shifts, rather than measuring IID accuracy. Same-seed runs are never duplicated into another split.

ETA label = seconds from JOIN to START, observed when service begins (COMPLETED or IN_SERVICE at cutoff). No-shows, cancellations and waiting/called without START are not used as observed ETA labels. This estimates wait conditional on service actually starting; selection/censoring means it is not a universal unconditional wait promise. Full ticket outcomes are retained in tickets.csv. Demand = successful joins per service per complete 15-minute open-intake bucket (not latent attempted demand). Current and future counts must not be used as predictors. Lags use contiguous, completed earlier eligible buckets, never cross runs, and remain null across missing buckets; no implicit zero substitution.

## Leakage prevention and modelling contract
- Features from queue replay immediately before JOIN: UTC hour/weekday, source, service configuration (duration/target), queue depth, compatible counter counts/state, prior-15-minute arrival/completion counts, compatible residual work and configured heuristic estimates. Domain may be used if business type is known at inference; service ID has only workspace-local meaning and should not be treated as a global semantic identity.
- Explicit ETA numeric allowlist: utc_hour, utc_weekday, waiting_total, waiting_service, compatible_open, compatible_idle, compatible_busy, configured_service_minutes, target_wait_minutes, arrivals_service_prev_15m, completions_service_prev_15m, baseline_wait_minutes, compatible_remaining_work_minutes, workload_wait_minutes. Optional categorical source/domain; encode unknown categories explicitly. Target: wait_seconds.
- Demand numeric allowlist: utc_hour, utc_minute, utc_weekday, lag1_arrivals, rolling4_arrivals. Optional known domain and local service context (not raw cross-workspace identifier). Target: arrivals. Missing lag handling must be fitted on train only.
- Never use split, seed, replicate, regime (simulation omniscience), workspace/ticket IDs, revision, absolute dates, label_available_at, outcome status, call/start/end times, actual duration, or future events as features. Keep IDs/times only for grouping/audit. No joining ticket outcomes into feature inputs. Configuration known at prediction time is allowed; the simulator's hidden sampled service duration/patience is not.
- Historical medians are fitted only on train, with documented minimum support and global fallback for unseen categories. Future model preprocessing, target statistics, hyperparameter tuning must use train and validation only. Do not select models based on the published test results; Phase 3B should pre-register model selection and evaluate once, and add a fresh unseen audit holdout if the published test informs decisions. Do not random-split ticket rows.

## Baselines (actual measured, synthetic only)
Historical ETA median: domain/service/4-hour UTC daypart (minimum 15 train examples), domain/service, global fallback. Queue depth: existing configured-duration ETA using waiting service depth and compatible idle/open counts. Workload: deterministic scheduling of compatible counters and older queued customers using configured service durations and an elapsed-work heuristic for currently busy counters, not future sampled durations. It approximates the queue policy and is not an exact predictor.

| ETA MAE in seconds | Validation (743) | Test (2085) |
|---|---:|---:|
| Historical median | 230.941 | 245.113 |
| Queue depth | 141.241 | 162.824 |
| Workload | 139.773 | 178.981 |

Workload helps slightly in validation but loses on held-out test: no improvement claim. Use queue depth as the important strong comparator along with historical and workload estimates.

| Demand MAE (joins/service/15 min) | Validation (480 common) | Test (690 common) |
|---|---:|---:|
| Historical slot median | 1.110 | 2.065 |
| Last bucket | 1.387 | 1.693 |
| Rolling four buckets | 1.177 | 1.543 |

Historical demand median uses domain/service/UTC slot, then domain/service and global median; minimum support 3. Lag coverage is deliberately limited during cold start and closure gaps. Common sample comparisons avoid favoring methods with lower coverage; individual coverage and all-eligible error also included, plus RMSE, nearest-rank P90 absolute error, signed bias (prediction minus label), and domain/regime/run breakdown. These are descriptive point estimates on correlated tickets, not confidence intervals. Real-world validation remains unavailable.

## Validation
- Phase 2 replay reconciled all 46 snapshots against manifest totals and ETA observed counts; split/date/ID/label consistency verified.
- Same seed reproduced identical events; different seed produced different events; scenario families disjoint; event domain entirely held out.
- M/M/1 sanity check using the same event engine with constant Poisson arrivals, exponential service, one counter, no abandonment/no-show or setup time: lambda 7.2/hour, mu 12/hour, utilization 0.6, theoretical Wq 7.5 minutes. Four seeded 500-hour independent runs, discard first 50 and final 10 hours; 12,711 starts, empirical Wq 7.3580 minutes, relative error 1.89% (predefined 20% tolerance). This checks the simplified stochastic engine, not real-world validity of multi-counter assumptions.
- Five workload tests, original analytics deterministic tests, frontend build passed. No browser redesign; earlier direct localhost and clean npm install limitations remain.
- No trained ML model, operational optimization, public deployment or real-world accuracy/adoption has been claimed.
