# Agent 1 · customer platform

Continue in /workspace/shubhavele on development/customer-platform. Base 1782343. See [checkpoint](../../phase0/evidence/customer-journey-checkpoint.md) for test commands and next steps. Production untouched.

- 230605e extends the single-session browser journey through authenticated media, verified recipient preview, payment simulation and publication retry.
- c7caabe migrates ownership. Run python3 scripts/ph0/progress.py for the 112/59 split. Agent 1 has 95 partial and 17 pending in the register. No additional formal acceptance claimed.
- 9a3db17 covers preview boundary and credit races.
- Studio remote agent2/studio 0d5429a responded. Separate review checkout /workspace/a1-studio-review at 0ffc744. Also monitor development/studio-photography. See integration-requests.md.

36f92b6 added explicit local TEST offer selection and fixed-term publication. See the checkpoint for verification and pending operational work.

25ba631 adds the local administrator commerce dashboard, reviewed offers, account subscriptions and fixed-term hosting renewal. [Verification and next actions](../../phase0/evidence/customer-journey-checkpoint.md). Latest Studio comparison b0a344c passed 30 isolated checks. No Studio changes or hosted acceptance.

Agent 3 audit fixes and the full Studio queue reconciliation are recorded in the [independent retest handoff](../../phase0/evidence/agent-3-audit-remediation.md). Resume the 112-item Agent 1 queue with GUEST01 event status, scheduled offers, and renewal reminders.

Shared integration cc1bfa2 combined 82b8540, e6bde6b and 83e9db7. Local customer suite 114 passed. Private pilot deployment and verification remain open. See deploy/customer-staging/PILOT.md.

DEV-07 · 7fb730cca3569bed212fee438342c225664e0a60 keeps renewal warnings visible and distinguishes unknown save outcomes from confirmed changes followed by failed refresh. Local node --test tests/commerce-admin.test.mjs passed 2/2 including Chromium at five widths and network interruption fixtures. Acceptance remains open. Agent 4 owns integration, deployment and infrastructure. See integration-requests.md for TEST dependencies.

### DEV-07 / REQ-040 / REQ-042 / REQ-060 · local TEST
Agent 4 integration source a33db3657dcd0408120d8d1e469b7acc434ab7a7. No new bindings, migrations or configuration. Keep local commerce disabled on hosted environments. Agent 3 can repeat with Chromium via PLAYWRIGHT_CHROMIUM_EXECUTABLE.

- npm run build passed (42 pages). Targeted catalogue-owner-browser tests passed for anonymous claim and synthetic checkout through publication, expiry, renewal and withdrawal. The operator view tracked the guest delivery boundary.
- node --test tests/commerce-admin.test.mjs passed 4/4 including 52 records, scoped denial, five viewport widths, subscription period boundaries and design compatibility. Three commerce tests also ran in the earlier combined run.
- REQ-060 now has a read-only published revision inventory grouped by exact stored pins including expired records. Missing and incompatible revisions require review. This excludes drafts, queued jobs and storage reconciliation. Global release and retirement stay blocked on dependencies and D09/D10. Original context remains in docs/phase0/evidence/2026-12-22-team-access-retry-capability-map.md.

### 2026-12-24 · local checkout, sharing and QA follow-up

Agent 4 can integrate 0f72c1cb210f514cfcaf035f4e31aa6ae2c33357 including 5e038908b69035be05b49968da247edc4fa32b21. Refresh the lockfile install (uqr 0.1.3 runtime, jsqr 1.4.0 test only). No new bindings or migrations. Keep hosted commerce, production and live payments disabled. No shared integration branch changes.

- DEV-07, REQ-040 and REQ-042 at 5e03890. Optional UTC start and exclusive end for manually activated direct TEST sales. Outside this interval no new grants or sales. Existing order terms and purchased subscriptions survive. Changed offer readback clears the plan and requires a new selection. Account history uses the current direct invitation owner, with no Studio or ownership-transfer support. Operator order history reports original quote, captures and entitlement. Commercial pricing, approved payer scopes, hosted MFA, provider and workspace checks remain open.
- REQ-055 at 5e03890. Local verified direct owner SVG QR. Chromium decoded the canonical live URL, including a check against a supplied override. Signed-out and unrelated access denied. Pending and completed withdrawal block downloads. Studio QR, hosted origin, privacy and sharing approval remain separate.
- npm run build passed 42 pages. XDG_CONFIG_HOME=/tmp/shub-config npm run test:customer passed 114/114 after correcting the unwritable default local registry path. With PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium, node --test tests/commerce-admin.test.mjs passed 7/7. The real catalogue synthetic purchase and publication case in tests/catalogue-owner-browser.test.mjs passed including stale price, original terms, QR decode, account history, expiry and renewal. No live provider.
- Agent 3 review requested against 0f72c1c for d9307bd findings. A3-DEF-015 homepage width at 390px and 200% text now 390px (was 397). A3-DEF-018 local static /app/ layout shift about 0.00031 (local baseline 0.0494, distinct from Agent 3 environment). Both mobile-entry-stability.spec.ts Chromium tests passed. Confirm on integration.
- A3-DEF-014 remains open. Retain selected file until validation finishes and preview only the validated bytes. Chromium guest-naadu.spec.ts passed. Node local-guest-images.unit.mjs passed 10/10. Chromium standalone guest-local-images.chromium.mjs passed after observing actual discard and pagehide revocations from a second same-origin test page because navigation lost console events. WebKit v2388 install failed with HTTP 403 even on retry. Agent 3 please rerun CROSS_BROWSER=1 npm test -- tests/guest-naadu.spec.ts --project webkit before closure.
