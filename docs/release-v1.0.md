# QueueLens v1.0 — bounded public pilot

Release documentation milestone: 31 December 2026.

**Live:** https://queuelens-pilot.likithsai634.workers.dev  
**Demo (no code):** https://queuelens-pilot.likithsai634.workers.dev/?demo=1

## Included

- QR/link joining, ticket recovery, customer status and optional connected-page alerts.
- Multiple services and counters, staff invitations, queue lifecycle and exception handling.
- Transactional workspace state and role-scoped WebSocket updates.
- Revision-pinned analytics and CSV / replay exports.
- Experimental manager-only ETA ML, demand baseline, original discrete-event benchmark and business-specific staffing planner.
- Invite-gated hosted deployment with resource caps and role-validated deletion.

## Evidence

- Hosted synthetic lifecycle passed: one 218 ms observed WebSocket call update, logical cleanup confirmed.
- Separate local short 50-connection test observed p95 52.2 ms (preflight 96.8 ms).
- 29.84% lower ETA MAE vs strongest baseline on 3,532 eligible independently simulated audit labels; demand candidate failed.
- 1,050 matched policy runs, with staffing and productivity trade-offs reported.

See [benchmarks](benchmarks.md), [live validation](live-validation.md), [architecture](architecture.md) and [interviewer guide](portfolio.md).

## Boundaries

v1.0 is a versioned portfolio pilot, not unrestricted production SaaS. No operator adoption, real-world prediction gains, hosted p95, soak, or free-tier SLA claims. Public sample is isolated and synthetic. New hosted workspaces consume one of 12 lifetime registrations. Prior failed synthetic workspace may remain orphaned. Real operator pilot, provider monitoring, physical device validation, retention/rollups and abuse controls remain future work.

This milestone changes documentation only; it does not redeploy or alter the verified runtime. Historical phase evidence is preserved.
