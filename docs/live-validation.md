# Phase 6B — hosted synthetic acceptance evidence

**Date:** 31 December 2026 (user terminal, India).  
**Endpoint:** https://queuelens-pilot.likithsai634.workers.dev  
**Environment:** Cloudflare Workers pilot, user Windows 11 PowerShell, Node v24.16.0, installed Chrome; disposable synthetic workspace.

The operator reported successful Wrangler deployment (initial version ID `51fcf670-0e66-4911-9776-fe7f4a18fb12`), followed by activation with a private creation secret. The initial version ID is not the current secret-bearing version ID. Corrective harness commit: [3166967](https://github.com/likith4sai/QueueLens/commit/31669670fefde4b60eb45385868eb7ec727f9621).

## User-provided terminal result

Credential and environment setup omitted. The following is the reported test output, not a newly run test or independently captured provider telemetry:

```text
npm notice run test:live
npm notice run node tests/live-smoke.mjs
Live HTTPS WebSocket call observed within 218 ms (one end-to-end observation, not p95).
PASS live HTTPS header, private creation, cookie flags, workspace refusal, origin, role access, guest/staff lifecycle, WebSocket and provenance checks.
Disposable synthetic workspace logically deleted (allocation remains consumed).
```

The script validates the manager and guest lifecycle, called/completed updates, protected event export and PILOT_OPERATIONAL provenance; the live lifecycle uses the manager role (separate invited staff and physical device workflows were tested locally, not in this live run).

## Corrective audit

Earlier cleanup returned 403 and masked the original test failure. A local Worker regression reproduced an incorrect session cookie when an unrelated Set-Cookie appeared first; exact historical edge cause remains unconfirmed. Role-specific cookie capture, stage diagnostics and normal owner-recovery cleanup were patched. Local targeted test passed; the subsequent hosted smoke above passed. The earlier failed workspace may remain orphaned; no operator bypass or automatic deletion of unrelated data was added.

For cleanup of a future failed test, keep the temporary gitignored `.wrangler/live-smoke-recovery.json` private; with the verified live origin set, `npm run test:live -- --cleanup-only` uses owner authentication, not a new allocation. The full live test always consumes a lifetime allocation; do not rerun merely to generate portfolio metrics.

## Remaining operational gates

One 218 ms observation is not hosted p95, a production SLA, or a load test. Quota headroom, 50-client/30-minute hosted soak, independent mobile physical scan, notification display, secret rotation/kill switch drills, and real operator onboarding are not verified by this output. No real customer throughput, adoption, or efficiency claims. See [release checklist](release-checklist.md).
