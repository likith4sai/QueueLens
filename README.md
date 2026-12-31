# QueueLens

**Intelligent, real-time queue management for service businesses.**

[![Live pilot](https://img.shields.io/badge/Live-Cloudflare%20pilot-ef7d21)](https://queuelens-pilot.likithsai634.workers.dev)
[![Open demo](https://img.shields.io/badge/Try-interactive%20demo-167b63)](https://queuelens-pilot.likithsai634.workers.dev/?demo=1)
[![License](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

QueueLens helps customers wait virtually rather than stand in line, helps staff coordinate service counters, and gives managers evidence to plan capacity. It is designed for food courts, banks, salons, universities, retail, government service desks and events.

**Status:** v1.0 bounded public pilot; HTTPS end-to-end workflow passed on 31 December 2026. Real-business efficacy has not been established. Workspace creation is invite-gated; the public sample is available without credentials.

## Explore QueueLens in two minutes

- **[Try the interactive demo](https://queuelens-pilot.likithsai634.workers.dev/?demo=1)** — isolated fictional sample; no account, code, or hosted allocation.
- **[Open the live pilot](https://queuelens-pilot.likithsai634.workers.dev)** — customers join an invited operator's real workspace via its QR code/link.
- **[Interviewer walkthrough](docs/portfolio.md)** — demo narrative, technical decisions, resume and interview evidence.
- **[Reproduce the benchmarks](docs/benchmarks.md)** — source data, model selection, evaluation and limitations.

## What users can do

| Customer | Staff | Business manager |
|---|---|---|
| Join remotely via QR/link; monitor position and estimated wait | Issue walk-ins; call, recall, start and complete service | Configure services, counter skills, intake and staff |
| Receive optional sound/browser alerts while the ticket page is connected | Handle cancellations, no-shows, requeues, transfers and breaks | Track waiting time, service time, utilization and pre-service exits |
| Cancel or recover a visit using a private recovery code | Filter/search queues and see waiting age | Export data; explore prediction and counter-layout comparisons |
| See anonymous ticket numbers on a public display | Work with role-limited access | Compare a proposed staffing plan without changing live operations |

Customer-facing ETA uses a configured workload baseline. Learned estimates are experimental, manager-only predictions; the platform does **not** silently replace the baseline with an unvalidated ML model.

## Architecture

React and browser Web Workers provide the UI, analytics and what-if planner. A Cloudflare Worker serves static assets, validates requests and routes registered workspaces. Each workspace is a SQLite-backed Durable Object (DO), with persisted ticket state, transactional mutations, event history and WebSocket fan-out. A separate ReleaseGate DO bounds hosted registrations.

```mermaid
flowchart LR
    C["Customer / staff / manager / display"] -->|HTTPS| W["Cloudflare Worker"]
    W -->|Static assets| C
    W -->|Pilot allowlist| G["ReleaseGate DO"]
    W -->|Scoped requests| Q["Workspace DO"]
    Q --> S[("SQLite: tickets, events, sessions")]
    Q -->|WebSocket updates| C
    Q -->|Manager event pages| A["Browser replay / analytics"]
    A --> X["CSV / replay JSON"]
    A --> M["Experimental prediction"]
    A --> P["Business planner Web Worker"]
```

[Architecture and security decisions](docs/architecture.md) · [Event data contract](docs/data-pipeline.md)

## Evidence, not marketing claims

| Result | Evidence and scope |
|---|---|
| ETA prediction | Depth-3 boosted-tree model: **104.79 s MAE** vs queue-depth baseline **149.37 s**; **29.84% lower** on 3,532 eligible ETA labels in 30 independent simulated audit runs |
| Demand prediction | Learned candidate **1.428** vs rolling-four baseline **1.305** MAE (joins/service/15 min); ML failed its gate; retain baseline |
| Staffing experiment | 1,050 simulated policy runs, 15 scenarios; equal-staffing changes passed in 6/15; allowing a fourth counter passed in 14/15 |
| Local realtime | 50 simultaneous connections, 250 observations, p95 52.2 ms (separate preflight run: 96.8 ms); short local smoke only |
| Hosted realtime | **218 ms**, one observed end-to-end call update over live HTTPS WebSocket; not p95, not a load test |

Every prediction and staffing result above is **synthetic**. Wait labels are conditional on service starting; demand is admitted joins, not latent demand. See [evaluation details and reproduction](docs/benchmarks.md) and [live validation record](docs/live-validation.md).

## Run locally

Requirements: Node.js 24 (tested), npm. Python 3.12 is needed only for research and some optional tests.

```powershell
git clone https://github.com/likith4sai/QueueLens.git
cd QueueLens
npm ci
npm run preview:local
```

Open http://127.0.0.1:8771. This loopback preview uses Miniflare/workerd and persistent local SQLite DO state. Stop with Ctrl+C. Create a local workspace, save the private owner recovery code, set up counters and services, then share a join link in another browser profile. QR codes pointing to localhost are not reachable by phones on other devices.

### Focused checks

```powershell
npm run test:access
npm run test:analytics
npm run test:prediction
npm run test:staff
npm run test:live -- --self-test
```

The last command is a **local** regression for the live harness; it never allocates a hosted workspace. Browser suites may require `npx playwright install chromium` or an installed Chrome path. See `package.json` for additional tests and [benchmark reproduction](docs/benchmarks.md) for Python research.

## Project layout

| Path | Purpose |
|---|---|
| `src/` | Worker, workspace/access logic, event replay, prediction and planning engines |
| `web/`, `public/` | React components, browser worker and static build |
| `research/` | Discrete-event simulation, extraction, baselines, model fitting and policy experiments |
| `data/` | Versioned simulated corpora, predictions, models, results and integrity manifests |
| `tests/` | API, browser, analytics, research parity, release and live smoke tests |
| `docs/` | Design decisions, historical evidence, limitations and deployment runbook |

## Release boundary

The hosted service is a bounded, invite-only **pilot**, not unrestricted SaaS. Creation requires a private operator code and is capped at 12 lifetime workspace allocations (deletion does not restore an allocation). Customers do not need that creation code. No paid API or GPU dependency; hosting remains subject to provider limits and account usage.

Do not put personal information in ticket labels. Owner deletion is logical, not a promise to erase provider backups or previously exported files. Browser-closed push, verified mobile physical scans, production soak, real operator validation and ongoing quota monitoring remain open. The original failed live test may have left an unrecoverable synthetic workspace. See [release checklist](docs/release-checklist.md), [deployment runbook](docs/phase6b-runbook.md) and [release notes](docs/release-v1.0.md).

## Attribution

QueueLens is MIT-licensed; bundled dependency notices are in [licenses/](licenses/). React, Cloudflare Workers/workerd/Miniflare, esbuild, Playwright, Python and NumPy support the project. The application workflow, event transformations, simulator, prediction comparison and staffing planner are project contributions. [Reuse register](docs/reuse-register.md) records functional references and candidate libraries, not wholesale imported competitor source.

Historical phase documents preserve the conditions and evidence at their respective checkpoints; the README and release record describe the current status.
