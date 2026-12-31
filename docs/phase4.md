# Phase 4 — Operations Lab and counter allocation

## What is implemented
A manager-only Operations Lab (workspace navigation) combines **observed snapshot signals** and an explicitly **SIMULATED** what-if benchmark. The live detector identifies waiting queues without compatible open counters, target breaches, capacity pressure (all compatible counters occupied), and idle eligible capacity. It recommends reviewing the situation, not assigning workers or changing settings automatically. Shared compatible counters may be counted for multiple queues; these counts are not additive. Oldest wait uses browser time at the latest received snapshot; stale snapshots and clocks can affect it. Operational flags do not establish causal bottlenecks or verified employee availability.

The what-if tool lets the manager choose among food court, bank branch, university, salon and event centre; normal, peak and surge/closure demand patterns; three-counter budget or allowing four counters; and five candidate layouts. Results come from a deterministic precomputed grid, not a new simulation per interaction or a fit to the current workspace. This keeps the frontend offline and avoids an additional server or paid API. A comparison JSON export records the selected scenario, reference, alternative and recommendation. Phase 3 models are not used as a substitute for simulation ground truth. The live customer/staff/manager workflows are unchanged.

## Experimental design
Reuse research/simulate.py's QueueSim unchanged. Compare reference (specialist A service 1, specialist B services 2/3, flex all three), cross-train A, cross-train B, both specialists, or add one flexible counter. No retraining of Phase 3 models; no actual cost or network calls. Automatic eligible FIFO; unchanged service times, arrival mix, patience/no-shows, counter 3 closure and intake closure schedules. Staffing hours are scheduled counter-hours rather than observed employee hours; cross-training assumes qualified staff without additional training or switching cost. This is an idealized counterfactual, not a deployment recommendation without local validation.

15 domain/regime scenarios, 6 planning and 8 independent audit seeds each, with all 5 layouts replayed per seed: **210 matched cohorts, 1,050 policy runs** (450 planning and 600 audit). Matched arrival, joined cohort service/duration/response attributes, seed and blocked intake checked for equality inside each matched cohort. Independent RNG streams already provided by simulator. No future arrival prediction used to select a layout in individual runs. Data provenance: synthetic; separate optimization seeds from Phase 3. Per-run results, observed waits and service counts included in data/optimization-v1/runs.json. Protocol in research/protocol-4.md. Selection strictly uses planning results; audit results are not used to choose another alternative. If planning pick fails predeclared gate, retain baseline. Audit gate tests >=2 percentage point gain in served-within-target fraction of all joined, paired bootstrap interval lower bound >0, completion rate decline <=2pp and per-service target-rate decline <=5pp. Bootstraps resample independent runs (1,000 draws); interval is descriptive and not multiplicity-adjusted. Eight runs per scenario are limited evidence. Waits measured only for started cases; all-join target metric penalizes never-started/censored customers; no-show, waiting cancellations and unresolved separately.

## Results
- Equal staffing: **6 of 15** scenarios passed (food surge, bank surge, campus peak, salon peak, event normal, event peak).
- Allowing four counters: **14 of 15** scenarios passed; food normal retained reference. Additional staffing is not free and does not always improve labor productivity.
- All outcomes are simulated. No aggregate real-world improvement or adoption claim.

### Example: bank surge (8 held-out runs; 1,154 matched joins)
| Metric | Reference | Cross-train both | Add one flexible counter |
|---|---:|---:|---:|
| All joins started within target | 63.17% | 68.02% | 81.46% |
| Completed before cutoff | 818 | 857 | 963 |
| Completion fraction | 70.88% | 74.26% | 83.45% |
| Mean wait (started only) | 7.80 min | 7.06 min | 4.13 min |
| P90 wait (started only) | 19.58 min | 18.98 min | 12.89 min |
| Waiting cancellation | 21.92% | 18.46% | 8.67% |
| Scheduled counter-hours per run | 17 | 17 | 23 |
| Completions per scheduled counter-hour | 6.01 | 6.30 | 5.23 |

Equal staffing target improvement 4.85pp (paired 95% interval 2.11–8.17pp). Additional counter target improvement 18.28pp (interval 15.60–20.48pp), but completion productivity declined from 6.01 to 5.23 per scheduled counter-hour. Service-level guard permits a limited decline (in cross-trained case general banking -2.0pp); service-level results are shown rather than claiming every queue improved. The chosen objective is target attainment, not financial ROI. Results and guard outcomes for all scenarios are in summary.json and available in UI.

## Reproduction
From root (Python standard library, Node):
    python research/optimize.py --out data/optimization-v1
    node tests/operations.mjs
    node scripts/build.mjs
    node tests/operations-browser.mjs

UI loads summary.json. Focused tests validate all 1,050 outcome reconciliations, 210 paired cohorts, fixed planning-only selection/gates, and five live signal states. Chromium smoke passed through intercepted HTTPS forwarded to actual workerd/Miniflare: live snapshot signal, scenario and staffing budget changes, alternative selection, export, desktop/mobile layout and no page errors. Mobile inspected at 390px, no horizontal page overflow. Prior phases' substantive results reused rather than re-running their entire suites. Production readiness remains a separate milestone; direct localhost browser and clean npm installation still unconfirmed. No cloud deployment or security audit yet.
