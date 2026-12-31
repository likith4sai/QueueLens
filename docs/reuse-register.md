# QueueLens reuse register — Phase 5A
Research date 2026-12-31. This is a candidate register, not a claim that source was imported. We are free to adapt proven functional patterns, but not proprietary code, assets, branding or indistinguishable UI without permission.

## Product patterns to adapt
- Waitwhile: personal status page, position/wait information, customer self-service/cancel, delay/business instructions. Use as functional reference for a recoverable status page. See https://waitwhile.com/ and its help centre https://help.waitwhile.com/ .
- Qminder: self-service kiosk, queue/public display, staff triage/filter, reassignment/transfer and historical insight. Use as workflow reference, not UI/code. https://www.qminder.com/ and https://support.qminder.com/ .
- These established feature patterns suggest that durable access, clear customer status, exception handling and fast setup matter more than adding another model. No claim of user counts or reuse rights for commercial source.

## Open source and library decisions

| Candidate | Verified license / relevance | Decision |
|---|---|---|
| qtrcipher/queue-management-system | Apache-2.0 repository; proposed queue, kiosk/QR, roles, requeue/transfer and retention workflows; early project, not proven adoption. https://github.com/qtrcipher/queue-management-system | Selectively adapt compatible tested modules/patterns if worthwhile; no wholesale NestJS/Prisma/PostgreSQL/Redis/Docker rewrite. Pin commit and inspect exact files before copying. Preserve LICENSE, applicable NOTICE and modification notices. |
| QSystem | GPL-3.0 Java queue-management project. https://github.com/apertum/qsystem | Reference only; not a direct import given copyleft distribution considerations and unrelated stack. |
| yuvisidhu19/Queue-Management-System | MIT per repository metadata, Django implementation. https://github.com/yuvisidhu19/Queue-Management-System | Reference only; confirm exact file license before any actual reuse. |
| node-qrcode | MIT, browser/server QR generation; replaces custom length-limited encoder. https://github.com/soldair/node-qrcode | Prefer subject to pinned version, bundle/scan verification and attribution. |
| SimpleWebAuthn | MIT, library documents server/browser usage including Workers runtime compatibility. https://github.com/MasterKale/SimpleWebAuthn and https://simplewebauthn.dev/ | Evaluate first in access foundation. No custom WebAuthn/crypto; validate origins, rpID, challenge lifecycle, recovery and device support. |
| @block65/webcrypto-web-push | MIT, Web Crypto-based Web Push candidate with Workers example. https://github.com/block65/webcrypto-web-push | Evaluate on actual Worker/device; no custom VAPID crypto; preserve notice/lock and verify security and availability. |
| web-push | MPL-2.0 library. https://github.com/web-push-libs/web-push | Not preferred for runtime/packaging; check exact license if ever used. |

For actual imports: record package/version or exact commit, file(s) and upstream URL, license text and NOTICE/copyright, modification details, dependency licenses, known limitations/security checks and test evidence under licenses/ or the register. Avoid wholesale codebase copying, stack duplication, or substituting a competing product. Existing QueueLens contribution: Worker/DO event-driven lifecycle, customer/staff workflow, analytics/export, workload estimate, reproducible simulation, model/baseline evaluation and optimization policy evidence. No imported code in Phase 5A.

## Supporting official documentation
- Cloudflare DO billing and free quotas: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Cloudflare rate limiting: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- Cloudflare Turnstile: https://developers.cloudflare.com/turnstile/ and server validation https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
- Push API: https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- WebKit: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ (supported iOS/iPadOS Home Screen web apps, not universal browser delivery)
- OWASP API Security Top 10: https://owasp.org/API-Security/
- OWASP WebSocket Security: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
- WCAG 2.2: https://www.w3.org/TR/WCAG22/

Free-tier quotas/entitlement may change; verify at deployment. License review is file/version-specific; do not interpret this preliminary register as blanket rights or a legal assurance. No proprietary UI copying.
