# Release checklist - QueueLens bounded pilot

## Deployment evidence and remaining gates

The bounded pilot is deployed; [hosted acceptance](live-validation.md) passed. Items below remain unchecked when partially verified, especially real-device, quota and soak requirements.

- [x] Wrangler deployment and private creation secret activation (user terminal).
- [x] Hosted synthetic lifecycle, role/origin checks and logical deletion passed (single 218 ms update observation).
- [x] Local release/access/staff regression and build passed per [preflight evidence](phase6b-preflight.md); advisory scan reported zero known vulnerabilities after pin.

### Full operational readiness gates (not all completed)
- [ ] On network-enabled computer extract a fresh copy and run npm ci, npx playwright install chromium if needed, npm run build. Do not reuse unrelated node_modules for this clean check. npm audit and npm audit --omit=dev; assess lockfile/license issues, fix relevant defects and rerun impacted checks. Do not infer no vulnerabilities from offline resolution.
- [ ] Run npm run test:release, npm run test:access, npm run test:staff. Browser usability test requires Python NumPy and OpenCV for QR decode; optionally set QL_CHROME to local Chrome. Use existing test proofs for untouched ML.
- [ ] Verify current provider free-tier SQLite Durable Objects, WebSockets, migrations, request/row/storage/duration quotas and edge abuse controls. Use isolated pilot Worker/DO namespaces. Deploy only after review; default configuration intentionally disabled. The separate migration v2 registers ReleaseGate. Set QL_RELEASE=pilot only with required secret and binding; NEVER deploy PHASE1A_LOCAL=1 or QL_LEGACY_TEST=1. Keep creation secret in provider secret storage, never Git, URLs, logs or client bundle; use two concatenated randomly generated UUIDs, share privately with invited operators only.
- [ ] Verify health and actual HTTPS origin, no mixed content, cookies Secure/HttpOnly/SameSite, no cross-site mutation or unregistered workspace dispatch, public sample isolation, pilot creation secret not exposed. Test owner deletion in disposable workspace (consumes one of twelve reserved IDs). Confirm actual QR scans and user flows on desktop and mobile, notification opt-in/fallback and offline recovery. Explicitly check secret rotation and operator kill switch (disable release mode).
- [ ] Run 50-client / 30-minute controlled soak with realistic queue operations and polling fallback; measure p95 updates, errors, disconnects, rate-limit behavior and provider counters. Record actual duration, test method, environment and measured quotas. Do not extrapolate local smoke to production.
- [ ] Set a conservative pilot cohort, monitor requests, DO row writes/reads, storage, errors and quota headroom. Provider limits are separate from application safeguards; registry adds a DO request per pilot API request. Disable release if abuse or budget risk occurs. Do not add paid dependencies without authorization.

## Before real operator pilot (future work, outside portfolio release)
- [ ] Operator informed of limited pilot capacity, shared rate limits and queue history cutoff. Provide data handling/retention summary, request no personal information in labels. Export needs explicit owner action before delete. No physical deletion/backup claim.
- [ ] Walk an invited operator through workspace setup/recovery, customer join, staff action, public display, and analytics. Use consented operational evidence and separately label simulated results. No adoption/accuracy assertions without observations.
- [ ] Validate alert visibility on actual devices and provide clear keep-page-open fallback. Full browser-closed push, WCAG certification, anti-bot/registration and incremental rollup remain unimplemented; unrestricted public SaaS is outside this release.
