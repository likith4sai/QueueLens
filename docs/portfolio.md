# Interviewer and portfolio guide

## Two-minute walkthrough (no credentials)

1. Open the [interactive sample](https://queuelens-pilot.likithsai634.workers.dev/?demo=1). It is a fictional, isolated sample, not real operator data.
2. Explain the customer problem: physical waiting, unclear turn timing and inefficient service routing.
3. Join a sample ticket, call it from the staff panel, start and complete it, and inspect the sample outcome counts. Full analytics and planning are not in the sample: use a local authenticated workspace following the README to demonstrate them; do not request the pilot creation secret publicly.
4. Walk through the [architecture](architecture.md), then compare the [benchmark evidence](benchmarks.md). Show why the demand baseline was retained.
5. Close with the [hosted smoke record](live-validation.md): shipped pilot, one 218 ms observation, real-operator validation still needed.

## Resume (adapt to actual contribution)

**QueueLens â€” Intelligent Queue Management Platform** | React, JavaScript, Cloudflare Workers, SQLite, Python, NumPy  
[Repository](https://github.com/likith4sai/QueueLens) Â· [Live demo](https://queuelens-pilot.likithsai634.workers.dev/?demo=1)

- Built and deployed a real-time queue management pilot with QR/link-based joining, scoped customer/staff/manager access, transactional ticket workflows and WebSocket updates.
- Implemented revision-pinned event replay, operational analytics, CSV export, point-in-time features and a reproducible synthetic evaluation; boosted-tree ETA achieved 29.84% lower MAE than the strongest baseline on 3,532 eligible simulated audit labels.
- Developed matched-seed counter allocation experiments (1,050 simulated policy runs) and a browser-based what-if planner; evaluated service targets, throughput and staffing productivity trade-offs.

Use only claims you can personally explain; acknowledge AI-assisted development where relevant. Do not describe the simulated accuracy as a real business gain.

## LinkedIn project description

QueueLens is a publicly deployed, bounded-pilot platform for managing physical and virtual queues across service businesses. Customers can join using a QR code or link, track their turn and receive optional in-page alerts. Staff manage ticket lifecycles, while managers access event-based analytics, exports and staffing simulations. The application uses React, Cloudflare Workers, SQLite-backed Durable Objects and WebSockets; Python/NumPy research evaluates waiting-time models against simple baselines using independently seeded synthetic audit cohorts. A boosted-tree ETA model reduced simulated audit MAE by 29.84%, while a learned demand model failed its gate and the rolling-average baseline was retained. A hosted HTTPS synthetic lifecycle test passed, including logical deletion. Physical-business outcomes remain unvalidated.

**Suggested skills:** JavaScript, Python, Machine Learning, Data Engineering, Cloudflare Workers.  
**Media:** live demo and repository links above.

## Interview questions and honest answers

| Question | Evidence-led answer |
|---|---|
| What did you ship? | A bounded live queue pilot, public demo, real-time role-scoped workflows and manager tools. |
| Why Durable Objects? | Stateful workspace isolation, transactional SQLite lifecycle/history and WebSocket coordination without a separate database service. Trade-off: provider coupling and quotas. |
| How did you prevent leakage? | Point-in-time replay features, train-only preprocessing, validation-only selection and a fresh seeded audit; no outcomes/IDs/hidden parameters in predictors. Started-only labels still have selection bias. |
| What improved? | Simulated ETA MAE fell from 149.373 to 104.795 s; demand ML did not improve, so retained rolling-four. The learned ETA remains experimental rather than replacing customer-facing estimates. |
| How did you measure realtime? | Local 50-socket short smoke and a separate single 218 ms hosted observation. Not a production p95. |
| Hardest release defect? | A 403 cleanup failure masked an earlier error. Reproduced a cookie-selection flaw locally, fixed the harness, preserved role authorization and confirmed subsequent live lifecycle/deletion. Exact original edge cause unknown. |
| What would you do next? | Validate consented operator workflows, quota soak and devices; collect adequately covered operational labels before ML promotion. Add durable rollups, retention and abuse controls before unrestricted self-service. |

All numbers link back to [benchmark evidence](benchmarks.md). No adoption, production SLA or real-world improvement claims.
