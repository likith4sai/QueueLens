# Benchmark evidence and reproduction

Release documentation consolidates recorded results rather than rerunning the experiments. All ML and staffing evidence is **SIMULATED**; neither the local smoke nor hosted synthetic test establishes customer adoption or real operational improvement.

## Prediction

See [raw summary](../data/ml-v1/summary.json), [full evaluation](../data/ml-v1/evaluation.json), [selection](../data/ml-v1/selection.json), [policy diagnostics](../data/ml-v1/policy_diagnostics.json) and [protocol](../research/protocol-3b.md).

Fresh audit: 30 independently seeded six-hour simulations, 5 domains × 3 regimes × 2 replicates; 4,354 joins, 3,532 observed ETA labels and 2,130 eligible complete demand buckets. Train-only preprocessing and validation-locked selection (no audit refit). Features available at join time exclude outcomes, identifiers and hidden simulation parameters. ETA labels are conditional on service starting; no imputation for censored tickets.

| Common audit rows | Strongest baseline | Candidate | Result |
|---|---:|---:|---|
| ETA (3,532; seconds MAE) | Queue depth 149.373 | Depth-3 boosting 104.795 | 29.84% lower MAE; research gate passed |
| Demand (1,650 of 2,130; joins/service/15 min MAE) | Rolling four 1.305 | Log-target ridge 1.428 | 9.41% worse; gate failed |

ETA paired run-bootstrap 95% descriptive interval for absolute error reduction: 28.73–62.46 seconds; RMSE 198.743 s; P90 absolute error 288.547 s; signed bias +14.832 s. The comparator is the strongest registered baseline, not an independently preselected comparator for simultaneous hypothesis tests. Event-centre audit (held out from training): 1,229 labels; 98.741 s model MAE vs 133.427 s baseline.

Range-guard diagnostic: 3,037/3,532 in-range ETA labels (85.99%); a hypothetical guard+fallback policy has 137.68 s MAE vs 149.37 s baseline (7.83% reduction across common rows). This is a secondary simulation diagnostic, not the deployed customer ETA. Demand common coverage is 77.46%; lag gaps and closure intervals cause abstention. Preferred rolling-four baseline remains; demand is admitted joins, not attempted demand.

Python/JS parity: 384 evaluation rows, max absolute difference 7.11e-15. Local warmed Node v24.16.0 (Windows x64), 20,000 calls/task: ETA 132.96 ms aggregate, demand 25.77 ms aggregate. These are pure inference averages, not request/production latency.

## Decision support

[Policy protocol](../research/protocol-4.md) · [summary](../data/optimization-v1/summary.json) · [run records](../data/optimization-v1/runs.json) · [Phase 4 methods](phase4.md).

15 scenarios, 210 matched cohorts, 1,050 policy runs: six planning plus eight held-out seeds/scenario, five layouts. Planning selects alternatives; audit gates target gain, completion and per-service regressions. Equal staffing passed 6/15; up to four counters passed 14/15. Assumptions include automated eligible FIFO and qualified cross-trained staff; no training/wage cost.

| Bank surge (8 audit seeds, 1,154 matched joins) | Reference | Cross-train both | Add flex counter |
|---|---:|---:|---:|
| Started within target / all joins | 63.17% | 68.02% | 81.46% |
| Completed | 818 | 857 | 963 |
| Mean started wait (min) | 7.80 | 7.06 | 4.13 |
| Scheduled counter-hours per run | 17 | 17 | 23 |
| Completions / scheduled counter-hour | 6.01 | 6.30 | 5.23 |

More staffing can reduce wait while reducing labor productivity. No operational efficiency claim about real firms. Business-specific planner is a separate exploratory matched-simulation tool; [assumptions and parity](phase5d.md).

## Runtime observations

| Observation | Recorded data |
|---|---|
| Local short 50-socket smoke | 250 observations/5 broadcasts, p95 52.2 ms; separate 6B preflight 96.8 ms |
| Public HTTPS synthetic test | One WebSocket call update observed in 218 ms; lifecycle and cleanup passed |
| Local dependency advisory scan | Zero known vulnerabilities after ws pin, as recorded in preflight; not an ongoing security assurance |

[Phase 6A](phase6a.md) · [Preflight](phase6b-preflight.md) · [Live evidence](live-validation.md). No hosted p95, quota soak or real-business validation.

## Reproduce locally (optional; not required for demo)

Use a disposable checkout or copy so generated files do not overwrite the published evidence unintentionally. Python 3.12, Node 24, pinned NumPy from `research/requirements.txt`.

```powershell
npm ci
python -m pip install -r research/requirements.txt
# Rebuild baseline corpus (optional: committed artifacts included)
python research/simulate.py --out data/synthetic-v1
node research/extract.mjs data/synthetic-v1
python research/baselines.py --out data/synthetic-v1
# Select, then independently generate and score the audit
python research/train_ml.py select
python research/audit.py
node research/extract.mjs data/audit-v1
python research/train_ml.py evaluate
python research/policy_diagnostics.py
node tests/prediction.mjs
# Counter policy evaluation
python research/optimize.py --out data/optimization-v1
node tests/operations.mjs
```

See [Phase 3A](phase3a.md), [Phase 3B](phase3b.md) and [Phase 4](phase4.md) for detailed protocol. Exact float bytes can vary across platforms/BLAS; avoid retuning published audit. The checked-in integrity manifests identify published artifact hashes, not guarantees of exact regenerated floating-point output. Read existing results before investing compute.
