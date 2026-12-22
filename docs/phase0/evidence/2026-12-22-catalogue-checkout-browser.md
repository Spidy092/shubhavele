# Compiled catalogue to paid guest invitation: local browser evidence

Review source baseline: `84ba5600effc5e7d0443e53c21f086bf1994b618`. This is a new composed regression for [REQ-042](../tickets/REQ-042.md), [REQ-045](../tickets/REQ-045.md) and [DEV-06](../tickets/DEV-06.md). It does not close Phase 4 or change any production code.

At 390 × 844, Chromium starts on the actual compiled Astro catalogue, opens the Naadu demo, follows **Customize Naadu**, edits and previews without signing in, signs up and verifies through local captured mail, and saves the draft to the owner. After one ₹123.45 synthetic checkout on a different loopback origin, the browser returns to the original order. The real status GET reports no entitlement; the owner POST discovers and verifies the capture without a webhook. The real application Worker queues and runs publication in local D1/R2. A clean guest context cannot open the frozen private preview; the guest link returns 404 before publication and 200 afterward. The signed-out guest’s main DOM markup and stylesheet text match the frozen checkout preview. A later owner edit and a hidden ceremony stay out of the guest response. The test asserts exactly one checkout and entitlement.

The browser exercises the compiled user-facing app. The application Worker, Better Auth, migrations, D1, R2 and independent delivery Worker run on local workerd, not browser API mocks. Only the Cashfree SDK/transport and outbound email are simulated. The test uses a temporary loopback TLS certificate; the publication schedule is invoked by the local test, not a hosted cron.

**Rerun:** On a clean checkout with pinned dependencies, Chromium and OpenSSL, run `ASTRO_TELEMETRY_DISABLED=1 npm run check`, `ASTRO_TELEMETRY_DISABLED=1 npm run build`, then `node --test tests/catalogue-owner-browser.test.mjs`. Optional: point `PLAYWRIGHT_CHROMIUM_EXECUTABLE` at an installed Chromium. The same browser test file is called by `bash scripts/ph0/full.sh` after the Astro build.

**Scoped results:** Astro check reported 0 errors, 0 warnings and 81 hints; Astro built 42 pages. Both Chromium tests passed without skips, including the existing catalogue/sign-in regression. JS/shell syntax, whitespace and patch application checks passed. This was not a full rehearsal or a clean full-repository asset audit.

Real Cashfree TEST credentials, provider SDK/checkout behavior, signed webhook delivery, external email, hosted routing/cron, hosted signed-out parity, physical devices and live operations remain unverified. No merchant, production or hosting change occurred.
