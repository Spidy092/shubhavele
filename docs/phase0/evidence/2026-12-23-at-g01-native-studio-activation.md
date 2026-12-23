# AT-G01 local acceptance · Separate personal and Studio activation

**23 December 2026 · Verified runtime `d430a104be9e3c7f6e1b50909a3076e82ad3d85e` · private local fixture only.** This verifies the documented AT-G01 scenario under D16 and the implemented purchase-gated single-use owner activation, not REQ-127, live sign-in, platform-wide superadmin, account recovery or release readiness.

## What ran

- Built the exact pinned app sources: the Astro static build emitted 42 pages. The test used the compiled customer dashboard, actual separate Photo Studio and customer Workers, Better Auth with encrypted local verification capture, disposable D1/R2, and a loopback-only Chromium 390 × 844 browser. Native email verification/session creation did not call Resend, Google or a hosted route. The browser used those same fixture-issued secure session cookies; the public signup exercise was at the actual API.
- Self-signup with an unsupported Studio role field produced an ordinary verified personal identity, no Studio or Team grant, and a usable personal draft. Its browser showed **Your invitations** and **Start a design**, not Gallery delivery. The Team Desk refused that identity and never exposed its form.
- With a fictional verified purchase, the independently authorized team subject could prepare the workspace and separately issue its single-use link. The unverified owner and a different verified customer could not redeem it; explicit replacement invalidated the prior link. A controlled test clock row represented actual 24-hour expiry. Expired and revoked-before-use links both refused redemption and left no membership or consume audit event. The normal same-link concurrent test granted exactly one membership.
- Opening an eligible link in the verified owner's browser did not redeem it. The browser removed the secret fragment, required an explicit click and then showed the separate **Gallery delivery** desk for only the intended Studio. A replay was refused. The Desk did not expose Team activation or the customer dashboard. An ordinary Studio owner could not provision a Studio or grant another membership via the Team API.
- The local ledger recorded the operator and purchased Studio, and recorded issue/consume outcome with the precise workspace and actor; the used token digest was removed. The customer's previously frozen invitation, draft, exact private photo and preview expiry were identical after the Studio changes. The fixture had no payment orders and no outbound requests from the Workers/pages.

## Reproduce

```sh
npm run build
node --check tests/studio-auth-boundary.workerd.test.mjs
node --test tests/studio-auth-boundary.workerd.test.mjs
SHUBHAVELE_AT_G01_BROWSER=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium node --test tests/studio-auth-boundary.workerd.test.mjs
git -c core.whitespace=cr-at-eol diff --cached --check
```

Native suite 1/1, and combined actual routed browser/Worker suite 1/1, both without skips. The first browser attempt had an incorrect literal for existing Team Desk refusal copy; corrected only the test assertion, not product behavior. No shared host, physical phone, production sign-in provider, actual paid acquisition, external link delivery, approval of added Studio roles, retention, biometric/capture privileges or restore/continuity flow was exercised. A fresh qualifying private host and named approved operator/buyer remain Phase 8 gates; a fixture purchase row is not receipt verification.
