# Phase 6B deployment runbook (controlled pilot)
> Current status: deployed and hosted synthetic smoke passed; see [live validation](live-validation.md). The steps below are for future authorized redeployment, not instructions to allocate another test workspace.

Use this only after clean install, audit and account Free-plan confirmation. Local configuration wrangler.jsonc must not be used for public hosting. wrangler.pilot.jsonc has a separate Worker name, isolated Durable Object classes and migrations, no preview URLs, and pilot release mode. Without the required secret, operational API remains disabled.

## Steps after account authorization
1. Run npm ci, npm audit, npm run build, and the focused release tests if not already completed on this source revision. Confirm Cloudflare Workers Free in the dashboard. Do not upgrade to Paid.
2. npx wrangler login (authorize in your browser); npx wrangler whoami. Verify the intended account and ensure the Worker name queuelens-pilot is unused or explicitly yours. No token sharing.
3. npx wrangler deploy --dry-run --config wrangler.pilot.jsonc --outdir .wrangler/pilot-dry-run
4. npx wrangler deploy --config wrangler.pilot.jsonc
   This first deployment is fail-closed without the secret. Check the exact HTTPS URL printed by the CLI, landing/demo and failed API health. Never enable PHASE1A_LOCAL or QL_LEGACY_TEST on hosted mode.
5. Generate a private creation code consisting of two concatenated random UUIDs. Save securely; do not commit, paste into chat, or add it to config. In PowerShell, generate via [guid]::NewGuid().ToString()+[guid]::NewGuid().ToString(). Run npx wrangler secret put QL_CREATION_CODE --config wrangler.pilot.jsonc and paste it into the interactive hidden prompt. This deploys a secret-bearing version. Review account and endpoint before activating. Health should now return mode pilot.
6. Test the HTTPS customer/staff/owner lifecycle, role/CSRF isolation, QR physical scan, notifications and recovery; use synthetic data only. The opt-in `npm run test:live` script requires QL_LIVE_ORIGIN and QL_TEST_CREATION_CODE in the caller's private environment and optional QL_CHROME for installed Chrome. It consumes one of 12 lifetime allocations and attempts deletion in finally. The corrected script passed public HTTPS validation on 31 December 2026; see the live validation record. For local regression use `npm run test:live -- --self-test`; for a saved failed synthetic workspace use `--cleanup-only` without consuming another allocation. Never print its credential. Do not start customer pilot until 30-minute soak, quota monitoring, device validation, and remaining checklist requirements pass.
7. To disable operations promptly in an emergency, remove QL_RELEASE from pilot config and redeploy the disabled configuration (or remove the QL_CREATION_CODE Worker secret). Verify health returns 403. Do not delete live namespaces without explicit data/export approval.

## Free-plan verification
Official pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/workers/platform/pricing/ (checked 2026-12-31). SQLite DOs supported on Free. Published limits: 100,000 DO requests/day, 13,000 GB-s/day, 5 million rows read/day, 100,000 rows written/day, 5 GB total SQL storage. Account-level remaining usage must be checked independently. Each QueueLens API request may use both gate and workspace DOs. A conservative cohort and account monitoring remain necessary; limits may stop requests during abuse. No guarantee against distributed abuse. Free plan does not mean unlimited requests.

Official secret management docs: https://developers.cloudflare.com/workers/configuration/secrets/. No paid service has been added.
