# Phase 3B — Supervised waiting-time and demand prediction

## Implementation and reproducibility
This is an offline research benchmark plus manager-only experimental integration, not a claim about physical businesses. No training labels come from physical businesses. NumPy 2.5.5 is the only new training dependency; no scikit-learn/Scipy or gradient boosting package was available and registry access was previously blocked. A compact implementation of standardized ridge, log-target ridge and shallow CART squared-error gradient boosting (deterministic candidate quantile splits, minimum leaf support) avoids adding a backend, GPU, paid API or online model dependency. NumPy is an external dependency, not bundled. Model training uses Python; model inference uses plain JS from a JSON artifact.

Protocol fixed in research/protocol-3b.md before fitting, selection artifact file hashed before audit generation. Models fit on train only; val selects minimum MAE; no refit or test tuning. Original Phase 3A test previously published baseline results, so it is a secondary evaluation. New audit has later dates and 30 separate seeded six-hour runs, 5 domains x 3 regimes x 2 replicates, each with predeclared rate and variability perturbations. 4,354 joins, 16,018 events; 3,532 observed ETA labels and 2,130 eligible complete demand buckets. Reuse Phase 2 replay features and Phase 3A baselines; no simulated hidden duration, regime, seeds, future labels or IDs included. Features listed exactly in models.json and ml_models.py. All reported ETA labels are conditional on service actually starting, not imputation of censored cases. The demand target is successful joins, not blocked attempted demand. Domain/time-of-day shortcuts excluded from learned models; demand uses last and rolling 4 complete contiguous intervals.

### Run from project root (Python 3.12, Node 24)
Existing Phase 3A data is included. For clean reproduction install research dependencies once if necessary:
    python -m pip install -r research/requirements.txt
    python research/train_ml.py select
    python research/audit.py
    node research/extract.mjs data/audit-v1
    python research/train_ml.py evaluate
    python research/policy_diagnostics.py
    node tests/prediction.mjs
    node scripts/build.mjs

Do not retune against test/audit; use independent new audit corpus and new version if designing another experiment. Selection output records source data hashes, numpy/Python versions, protocol hash and model SHA-256. Exact float bytes may differ across BLAS/platforms; reported values are from this environment. data/ml-v1/evaluation.json contains coverage, MAE, RMSE, P90 abs error, bias, per-domain/regime/run metrics and paired run-bootstrap intervals; per-row predictions, parity cases, policy diagnostics and latency are included. The fresh audit provenance is recorded in data/audit-v1/manifest.json. Integrity manifests verify artifact bytes.

## Model selection and evaluation
ETA training: 2,380 eligible labels. Validation: 743. Demand training: 1,440 eligible of 1,728 complete buckets; validation 480 of 576. Fixed candidates:
| Candidate | ETA validation MAE (s) | Demand validation MAE (joins/15-min/service) |
|---|---:|---:|
| Ridge | 116.9963 | 1.1348 |
| Log-target ridge | 610.4622 | 1.1203 |
| Boosted depth 2 (80 trees) | 109.0844 | 1.1328 |
| Boosted depth 3 (100 trees) | 108.2006 | 1.1407 |

Selected depth-3 boosted trees for ETA and log-target ridge for demand. No candidate selection from test or audit. Log-target ridge can extrapolate poorly, especially in demand surge cases; no method assumed superior.

### ETA all common eligible rows, MAE (seconds)
| Split | Rows | Historical median | Queue depth | Workload | Selected |
|---|---:|---:|---:|---:|---:|
| Validation | 743 | 230.941 | 141.241 | 139.773 | 108.201 |
| Original test | 2085 | 245.113 | 162.824 | 178.981 | 114.077 |
| Fresh audit | 3532 | 229.081 | 149.373 | 157.498 | 104.795 |

Fresh audit relative reduction vs strongest comparator 29.84% (44.58s MAE). Paired 1,000-run-bootstrap 95% interval of absolute-error reduction 28.73–62.46s. This interval uses independent simulation run resampling, not an IID ticket assumption; comparator chosen as strongest from all registered baselines and interval is descriptive, not a simultaneous hypothesis test. RMSE 198.743s, P90 abs error 288.547s, signed bias +14.832s. Event centre excluded from training; event audit 1,229 ETA labels, model MAE 98.741s vs best baseline 133.427s. Gate passed all four criteria. This checks simulated distribution shifts only.

### Demand common eligible rows, MAE (joins/service/15min)
| Split | Rows | Historical median | Prior bucket | Rolling 4 | Selected |
|---|---:|---:|---:|---:|---:|
| Validation | 480 | 1.110 | 1.387 | 1.177 | 1.120 |
| Original test | 690 | 2.065 | 1.693 | 1.543 | 1.886 |
| Fresh audit | 1650 | 1.501 | 1.528 | 1.305 | 1.428 |

Audit common coverage 77.46% of 2,130 complete buckets; missing lag history and closure gaps cause abstention. ML error was 9.41% worse than rolling-average baseline. Paired audit interval -0.3375 to +0.0080 joins/bucket, fails gate. Keep rolling 4 as preferred. Demand improvements not claimed.

### Range guard diagnostic (post-lock, not used for selection)
Operational shadow predictions abstain on missing features or values outside training marginal ranges (not a full OOD detector). Of 3,532 audit ETA labels, 3,037 (85.99%) were within range; model MAE 84.09s vs queue-depth 97.69s on that subset. A hypothetical policy using model in-range and queue-depth fallback on the other rows would have MAE 137.68s vs 149.37s (7.83% reduction) across all common eligible audit rows. This is a secondary descriptive simulation diagnostic, not deployed customer ETA or a new promotion criterion. Demand remains baseline preferred despite any posthoc subgroup diagnostics.

## Integrated prediction lab
Manager Analytics -> Prediction lab: benchmark summaries clearly marked SIMULATED/research-only; initial waiting estimate for recent WAITING/CALLED tickets using the actual JOIN-time replay features, not the current ticket's status as a feature. No continuously updated ML remaining wait claim. For current 15-minute UTC interval, reconstruct forecast from its start, show learned experimental output and rolling average only if four previous complete contiguous intervals are available and service/intake is continuously observed open since bucket start. Partial current arrivals never enter the forecast. With cold-start data or guard failure, display unavailable; current customer-facing ETA remains dynamic configured baseline (manual staff call vs simulated automatic call is a material domain gap). The whole model is bundled in frontend, but actual workspace data access requires manager-authorized event replay. No private customer data is sent to an AI API. This architecture remains compatible with existing free deploy plan; no live training.

## Verification record
- Replayed and reconciled all 30 audit snapshots (reuse Phase 2 engine). Validated unique seeds, chronological separation, provenance, labels, fixed candidate selection, artifact digest.
- Python/JS parity on 384 evaluation rows (max absolute difference 7.11e-15); missing inputs/outside training range cause abstention; verified forecast excludes current bucket joins, respects intake closure and gaps.
- Warmed Node v24.16.0 Windows x64 pure JS inference, 20,000 calls per task: ETA aggregate 132.96ms (~0.00665ms/call), demand 25.77ms (~0.00129ms/call). Measured local process average, not p95, network, UI, replay or production latency; hardware/load varies.
- Existing deterministic analytics regression and esbuild frontend passed.
- Chromium analytics smoke through intercepted HTTPS routed to workerd/Miniflare: dashboard, window filter, labeled ETA CSV, replay JSON, prediction lab and pending ticket. Mobile (390px) was inspected and model results made visible in stacked rows. Desktop and mobile screenshots were taken. Direct localhost browser and clean npm dependency install remain pending.
- Model inference bundle is portable; no server-side dynamic model service, customer-facing ML or production performance claim.

## Next milestone (not implemented)
Phase 4: practical operations simulator/what-if comparison, bottleneck detection and counter allocation recommendations. Use paired seeds, full cohort outcomes, throughput/wait/abandonment/utilization trade-offs. No optimization accuracy/efficiency claim before measurement.
