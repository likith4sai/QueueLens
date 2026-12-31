# QueueLens — Phase 5D: local intelligent queue management
Universal physical/virtual queues for food courts, banks, universities, salons, retail and event service centres. React + Cloudflare Workers + SQLite-backed Durable Objects, event-driven queue lifecycle, realtime WebSockets, analytics and reproducible synthetic ML/optimization research. The prototype is local-only, not publicly deployed.

## Run on your computer
From the QueueLens directory in PowerShell:

    npm ci
    npm run preview:local

Open http://127.0.0.1:8771. The preview uses the same Miniflare Workerd runtime, static assets and SQLite Durable Objects used in the direct Chromium run. For the existing validated dependency caches on this computer, use:

    .\scripts\start-preview.ps1

The included compiled React bundle is ready; preview binds only to loopback and saves data under .wrangler/local-preview-v5b. Stop with Ctrl+C. Keep the same port to preserve browser cookies and metadata. The normal npm run dev Wrangler path remains available, but separate-terminal browser connectivity was not independently verified in this managed environment. Preview startup printed ready at port 8771; the separate PowerShell HTTP request timed out. The actual direct Chromium test against a Miniflare endpoint succeeded.

The Worker API defaults to disabled. Local commands set PHASE1A_LOCAL=1; never use this flag for public deployment. A separate HTTPS-only, invite-gated pilot release mode is implemented but not deployed or provider-validated. A pinned npm lockfile has been resolved offline from existing integrity-bearing metadata. Phase 6B preflight successfully installed dependencies; after pinning patched ws 8.23.4, npm audit reported zero known advisories. Build and focused release tests passed. Actual provider deployment remains blocked on account authentication. See docs/phase6a.md and docs/release-checklist.md.

## Try the product
1. Create a business workspace; **save its private owner recovery code outside QueueLens** and use Open workspace to recover access. Prefer a test workspace before entering any real customer information.
2. Configure services and counters, pause/resume intake, open/close idle counters, generate a public join link and QR.
3. Invite a staff member with Team access. In a separate private browser profile, enter the one-time staff invitation; staff can issue walk-ins, call, start, complete, cancel and mark no-show but cannot see manager analytics/config.
4. In another browser, open the public join link. Join without an account; recover in another tab or by saving a private ticket recovery code, monitor estimated wait and turn, cancel or start a new visit after terminal state. Keep page open: background notifications are not yet supported. QR localhost links work only on this machine; phones require reachable HTTPS later.
5. Public display shows anonymous called/serving ticket numbers and counter. Owner Analytics provides event-based metrics/export and experimental Prediction Lab; Operations Lab shows synthetic staffing comparisons.
6. If an action result is ambiguous after network loss, resolve the persisted pending action instead of issuing another ticket. Retrying uses the original operation key.

## Verification
    npm run test:access
    npm run test:browser
    npm test
    npm run test:analytics

The browser suite uses an actual direct local Miniflare site where available, with explicitly reported intercept fallback. In the final 5B run, direct site and browser WebSocket passed. Node scripts support environment variables QL_MINIFLARE, QL_PLAYWRIGHT, QL_NODE_MODULES and PLAYWRIGHT_BROWSERS_PATH for existing installations. Playwright may require npx playwright install chromium after normal npm installation.

See docs/phase5b.md for evidence, limitations and access migration; docs/phase5a-audit.md for the original findings; docs/product-requirements-v1.md for release requirements and docs/reuse-register.md for reuse planning. Earlier research results and limitations below are historical and unchanged.

## Phase 6B - deployment preflight (not deployed)
Clean npm ci succeeded before the audit remediation; npm install then applied the single ws 8.23.4 override. npm audit reported zero known vulnerabilities, build and release/access/staff tests passed using installed dependencies. Wrangler deployment dry-run succeeded. See docs/phase6b-runbook.md for the separate pilot configuration and remaining authentication, free-plan, live validation and soak gates. Never use the local release flag publicly.

## Phase 6A - release candidate
- Controlled pilot workspace creation, public QR joining, explicit secure HTTPS release mode, API disabled by default.
- Request / command validation, workspace routing allowlist, fixed-window rate limits, session caps, connection caps and bounded history; owner deletion and guest identity retention.
- Short local 50-connection WebSocket smoke: 250 measured observations across five broadcasts, p95 52.2 ms. This is not a production SLA or a 30-minute soak test.
- Production headers and local browser offline/reconnect check; previous Phase 5E SQLite state migration tested with existing sessions, event history, recovery and command replay.
- `npm run test:release`; migration test accepts the extracted Phase 5E worker path. Do not publicly deploy until the remaining gates in docs/release-checklist.md are addressed.

## Phase 5E - customer-facing usability
- On a live customer ticket, optionally enable browser notifications or sound. Keep the ticket page open and connected. Permission denial and unsupported devices fall back to the visible status. No closed-browser push, SMS or email delivery.
- Owner share and public display offer downloadable black-and-white SVG QR codes (supported short join URLs, 106-byte encoder limit). Copy the public link if too long.
- Try the interactive sample from the setup screen or `/?demo=1`. It is an isolated fictional walkthrough, not a live backend or real operations dataset.
- Improved keyboard navigation, touch targets, responsive layout, status feedback and reduced-motion support.
- Validation: `npm run test:usability` (requires Playwright browser and Python OpenCV + NumPy for QR decoding; optional QL_CHROME points to installed Chrome). See docs/phase5e.md for evidence and limitations.

## Phase 2 additions
Manager navigation now includes **Analytics**, with a revision-pinned event pipeline, historical wait/service metrics, activity charts, service breakdown, observed counter utilization, pre-service exit proxy, and data quality. Export event/ticket/ETA feature/demand CSV and full replay JSON. Data contract, definitions, migration, reproducibility and verified checks: docs/data-pipeline.md.
The examples/local-qa folder contains a tiny local QA snapshot and its deterministic exports; these are not real-world training data. Reproduce with node scripts/replay.mjs examples/local-qa/snapshot.json data/exports 1.
Run npm run test:analytics for deterministic and real-runtime analytics checks; npm run test:analytics:browser for the separate browser test. Phase 1B acceptance remains available through npm test. Optional migration check: node tests/analytics-migration.mjs path/to/extracted/phase1b/worker.mjs.

## Phase 3A additions
Reproducible offline discrete-event simulation (46 independent synthetic runs), leakage-aware chronological/scenario-family partitions, ETA and demand features and six baseline methods. See docs/phase3a.md and data/synthetic-v1/baselines.json for actual results and limitations. No model is trained or connected to the live ETA yet.

    python research/simulate.py --out data/synthetic-v1
    node research/extract.mjs data/synthetic-v1
    python research/baselines.py --out data/synthetic-v1

The corpus is explicitly SIMULATED; use the included feature allowlists and do not train on identifiers, outcomes, or inaccessible simulation parameters.

## Phase 3B additions
Offline NumPy regression/boosting comparison, train-only preprocessing, validation-locked selection, 30-run fresh independent audit, JSON models and portable JS inference. Manager Analytics includes experimental Prediction Lab with join-time ETA and current-bucket demand forecast. Public customer ETA is intentionally unchanged. The synthetic ETA research candidate passed its predefined gate; demand rolling average remains preferred. See docs/phase3b.md, research/protocol-3b.md and data/ml-v1/evaluation.json for actual results, guard coverage, leakage controls and limitations. Reproduce using the exact instructions in phase3b.md (model training requires NumPy; inference does not).

## Phase 4 additions
Manager Operations Lab with snapshot-based bottleneck signals, a reproducible precomputed 15-scenario staffing comparison grid, five counter layouts, matched planning/audit simulations (1,050 policy runs), evidence gates, staffing/service-level trade-offs, and comparison JSON export. All scenarios are explicitly synthetic; no automatic operational changes. See docs/phase4.md and research/protocol-4.md. Run node tests/operations.mjs and node tests/operations-browser.mjs for focused checks. Phase 5 remains production security, normal connectivity/dependencies, performance and deployment.

## Phase 5A — product audit
See [audit findings](docs/phase5a-audit.md), [diagnostic evidence](docs/phase5a-probe-results.json), [v1 release requirements](docs/product-requirements-v1.md), and [reuse register](docs/reuse-register.md). This checkpoint is audit-only; product gaps are not implemented fixes. Not production-ready; revised product completion estimate 70%.

## Phase 5B — durable local product access
**Current local entry point (verified Miniflare path):**
```powershell
npm install
npm run preview:local
```
Open http://127.0.0.1:8771. If the validated existing runtime/frontend dependency caches are available on this computer, use .\scripts\start-preview.ps1 with the included built frontend instead. Preview uses separate durable state. Save the owner recovery code during setup; reopen using that code if cookies expire. Invite staff through Team access; customers use a public QR/link, then save a private recovery code if desired. Public links never contain access codes.

The previous Phase 1B verification and limitations above describe historical milestones, not the current access behavior. For current evidence, limitations and migration, see [Phase 5B](docs/phase5b.md). Run npm run test:access and npm run test:browser for the new secure access path; npm test retains legacy fixture regression. No public deployment yet.

## Phase 5C — business and staff operations
Current local milestone includes service admission controls, staff recall, requeue/transfer to queue tail, staff breaks with finish-current behavior, queue search/filter/waiting age, owner onboarding, assisted quick check-in and printable QR signs. Original ticket identity retained; v3 exception events replay with v1/v2; exception visits excluded from ordinary ETA ML labels. Run npm run test:staff and npm run test:staff:browser. See docs/phase5c.md for evidence and remaining limits.


## Phase 5D — business-specific planning
Operations Lab now defaults to the editable business planner. Generate matched simulated cohorts locally in a Web Worker, compare your workspace's enabled services/counter skills against alternatives, change demand/service/patience/shift assumptions, optionally use recorded admitted-arrival averages, view denominators and export results. Advanced research benchmarks remain separate. Run npm run test:planner (Python + Node) and npm run test:planner:browser. See docs/phase5d.md for protocol, evidence, and limitations. No production staffing change or deployment.

