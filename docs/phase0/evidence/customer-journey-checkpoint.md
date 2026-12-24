# Customer journey checkpoint

Customer writer on customer/test-journey-2466 from 2466b28. The two-person brief supersedes the legacy six-person allocation for customer editing. Reserve public/app/studio.js and tests/studio-section-context-retry.spec.ts for REQ-028/030/031. No shared API, storage, migrations or Studio changes. Studio writer retains studio-source. No independent review yet.

Exercise a synthetic owner editing a hidden gallery. After interruption, retry a versioned PUT once on reconnect. Require acknowledgement before Saved, preserve conflicts and refuse automatic retry on denial. Roll back by reverting the client and test commit. No data migration.

REQ-017/018 anonymous Naadu scope covers src/studio/guest-naadu.js, src/pages/app/index.astro and tests/guest-naadu.spec.ts. Check independent hidden text, last removal recovery, reload and claim. Revert the guest change to roll back. Existing claim format stays unchanged.

## Execution register · development/customer-platform

Continued on the dedicated development branch after 1fd5b3d. No migration, deployment, real payment, external email or change to production settings.

| Commit | Local evidence | Remaining work |
| --- | --- | --- |
| 1fd5b3d | REQ-028/030/031. Chromium section context retry, duplicate, undo and reorder suites passed 23/23. Offline edits reconnected at 320, 360, 390, 768 and 1440 px. Mock API exercised dropped response, stale acknowledgement, denial and conflict. | In-tab only. Test durable recovery after browser termination, interrupted uploads and other authorized roles. |
| bc9c1ba | REQ-017/018. Guest Naadu test passed with hidden copy, independent edit, removal, keyboard undo, preview, reload, account mismatch and lost claim response. Six storage warning tests passed. | Anonymous text only. Local photos remain temporary. Extend coverage to the other supported designs. |
| c06e693 | REQ-033. Native local workerd journey passed with a post-publication PNG, rejected stale update, frozen preview, unchanged guest HTML until republish and a stable URL afterward. | Real hosted TEST and browser-to-Worker journey still open. |
| 5d9e232 | Save feedback suite initially failed at 390 px because the fixture called tap without touch support. Enabled touch and reran both widths successfully. | Physical devices untested. |

Astro built 42 pages. Check reported 0 errors and 0 warnings with 125 hints. Phase 0 passed 116 tests. Customer suite passed 113 after setting XDG_CONFIG_HOME to a writable directory for Miniflare. The extended journey was also run separately. Browser suites use synthetic endpoints. No combined 19-step hosted pass.

## Additional integration and regression results

- 3114d78 extends tests/catalogue-owner-browser.test.mjs. Chromium followed the real local catalogue to Naadu, duplicate, move, remove, undo, preview, signup, captured email verification and claim. Checked distinct IDs, preserved hidden text in D1 and exclusion from guest HTML. Two selected flows passed. The extended synthetic checkout flow passed again after adding checks for editing after publication, old HTML while queued, same-link update and unchanged checkout snapshot. Other payment recovery flows in this file were not rerun.
- 3720dd8 covers REQ-016. The combined browser run passed 37/38. At 1440 px the cancelled drag did not announce unchanged order. Centering both endpoints reproduced the failure across widths. Moving the pointer while pressed before scrolling to the external heading verified cancellation and order without changing the application. All five widths passed the targeted rerun. The other 33 cases were not rerun after the fixture change.
- The full local customer suite including c06e693 passed 113/113 on rerun. No hosted or production claim.

## Resume

1. Fetch origin, compare main and development/studio-photography, then read Agent 2's status and integration requests. No shared schema changes before coordination.
2. Export ASTRO_TELEMETRY_DISABLED=1, XDG_CONFIG_HOME=/tmp/shub-config and PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium. Run npm run test:customer, npm run build and npm test -- tests/guest-naadu.spec.ts tests/guest-storage-warning.spec.ts tests/studio-section-*.spec.ts. Use PYTHONDONTWRITEBYTECODE=1 bash scripts/ph0/run.sh for registers.
3. Extend the Chromium journey at 3114d78 to include authenticated private sharing and photo upload in the same session. Exercise photo reselection after claim, upload interruption and conflict recovery. Verify plan selection and simulated checkout without activating unapproved offers.
4. TEST access blocker: the proxy rejected CONNECT twice (403) for shubhavele-customer-staging.bhaivatech.workers.dev from origin/test/customer-cloudflare at 3a5030c. Wrangler reports no authenticated session. Verify the authorized staging endpoint and access before deployment. Never use live bindings as fallback.

## Resume after 9a3db17 · supersedes earlier resume list

Working directory /workspace/shubhavele, development/customer-platform. Customer baseline 1782343. See docs/agents/agent-1/status.md and integration-requests.md. No production changes or migrations. Use git log -1 for the documentation head. Revert individual commits to roll back local changes.

- 230605e passed node --test --test-name-pattern='real catalogue to cross-site' tests/catalogue-owner-browser.test.mjs. Steps 1–25 and 27–35 exercised locally on Naadu with captured email, isolated recipient and guest, synthetic PNG reselection after claim, private and public R2 byte comparison, frozen share after edit, simulated checkout, stable URL and replay with one entitlement. Initial raw DOM comparison failed because authenticated and public image paths necessarily differ. The test now checks private denial, public route and identical bytes before comparing markup. Step 26 still uses the single fixture price without explicit plan selection. No full hosted or device pass.
- 9a3db17 passed node --test --test-name-pattern='final slot race' tests/application.test.mjs. Earlier npm run test:customer passed 113 before this additional test. npm run build produced 42 pages, npm run check reported zero errors or warnings. npm run test:customer:browser rendered 145 combinations. All 38 combined editor tests passed using the command above. The full unrelated Playwright catalogue was not run.
- c7caabe passed bash scripts/ph0/run.sh (12 Python + 105 Node). Owner allocation validated against backlog and Agent 2 queue. Delivery labels are carried forward, not a new audit. No newly accepted requirements. Original scenario outcomes retained.
- node --test tests/price-admin-preflight.test.mjs tests/price-admin-preflight.browser.mjs passed 8 isolated checks. Current synthetic administrator ledger remains separate from Worker checkout.
- Hosted proxy still rejected CONNECT twice, Wrangler unauthenticated. The staging gateway at 3a5030c explicitly denies writes. No remote ledger or live binding verification.

Next implement REQ-040/041/042 explicit TEST selection, versioned operator review and stale quote rejection. Record the API before changes. Pin offer and duration with the original order, feed verified expiry to initialPublicationStatement, then test REQ-057 expiry and authorized renewal independently of subscription rights. Keep unapproved terms disabled. Follow with durable offline recovery, inventory matrix and remaining register queue. Continue tracking both Studio branches.

## 36f92b6 · REQ-040/042/057 local hosting term

Step 26 now exercised in the same 35-step fixture. Run node --test --test-name-pattern='real catalogue to cross-site' tests/catalogue-owner-browser.test.mjs after npm run build. The required selector starts blank. A stale key returns 409 with no order. The verified synthetic payment pins 14 fixture days from confirmation on the original job and republication. One entitlement and one provider order survive replay. This is a single configurable local offer. No commercial duration approved.

Local results: Chromium journey passed, 42 pages built, npm run check passed, npm run test:customer 114 passed, node --test tests/hosting-offer.test.mjs 2 passed, bash scripts/ph0/run.sh 117 passed after reconciling the schema contract. Earlier 38 editor tests predate this change.

Apply 0005 only to isolated application D1 before opting in. See docs/agents/agent-1/integration-requests.md for rollback. No hosted changes. Next bridge the isolated reviewed pricing ledger to offer versions, add subscription grants and authorized renewal, test expiry and restoration with a controlled clock. Continue durable recovery and full browser regression. Acceptance remains open.

## 25ba631 · Local commerce and hosting lifecycle

Resume in /workspace/shubhavele on development/customer-platform. This entry supersedes earlier next steps. Run git status -sb and git rev-parse HEAD for the documentation tip. No unfinished edits intended. The register still has 95 partial and 17 pending for Agent 1, zero formally accepted. DEV-07, REQ-040 and REQ-057 advanced locally. Preserve prior evidence from 2026-12-22-team-access-retry-capability-map.md and 2026-12-22-agent5-commerce-reconciliation.md in this directory.

Use disposable application D1 through migration 0006. No Studio schema change. TEST_COMMERCE=enabled requires development, AUTH_LOCAL_DEV=true and loopback APP_ORIGIN. Use HTTPS for synthetic checkout. No operator is seeded. The Worker at /api/admin/commerce/dashboard checks the verified account and OPERATOR_ACCESS binding. Every request requires a fresh scope check with the session cookie. The test double returns matching subject, action, mfaVerified=true and future expiresAt in milliseconds. No actual MFA provider, live payment or hosted configuration was enabled.

A draft sets price in INR paise, hosting days and optional subscription days. Submit for separate approval before activation. Retire to stop new orders and retain recovery. To revert pricing, copy a previously active version under a new key and repeat review. Disable TEST_COMMERCE to return to legacy configuration, checking static checkout settings first. Preserve ledger, order history and jobs. Scope is one active local offer. Synthetic references are unique. Subscription suspension and cancellation do not withdraw a site. Manual hosting renewal requeues the published revision for the original term and refuses pending withdrawal. The dashboard counts the D1 mirror. Delivery checks the actual published object.

### Verification

Use the environment variables from the earlier checkpoint. Finish the build before browser runs. One concurrent rebuild interrupted a password-reset navigation. The clean rerun passed.

- npm run check reported 0 errors, 0 warnings and 123 hints. npm run build produced 42 pages. npm run test:customer passed 114.
- node --test tests/catalogue-owner-browser.test.mjs tests/commerce-admin.test.mjs tests/hosting-offer.test.mjs passed 9. This includes retirement during checkout and switching prices after purchase. After suspension changes, reran the four commerce and offer tests plus the real catalogue to cross-site test. All five passed. The latter checks counts at the precise cutoff, restored guest content, subscriber status, republishing and withdrawal.
- npm test -- tests/guest-naadu.spec.ts tests/guest-storage-warning.spec.ts tests/studio-section-*.spec.ts passed 38 before the final account display changes. Dashboard Chromium checks cover widths 320, 360, 390, 768 and 1440.
- bash scripts/ph0/run.sh passed 12 register, 95 module and 10 identity tests.
- REQ-025 was independently checked with the current customer sources and an isolated git archive of origin/agent2/studio b0a344c studio-source/service. Run node --test scripts/ph0/identity.test.mjs tests/studio-{auth-boundary,context,project-read}.workerd.test.mjs studio-source/service/tests/{tenant-workerd.test.mjs,operations.browser.cjs,commercial-review.test.mjs} in that combined temporary copy. All 30 passed. The new album entry checks identity and active membership. Album rendering and hosted binding verification remain separate. No merge. development/studio-photography was absent.

### Remaining priority order

1. Add scheduled multi-offer selection with audience checks and complete historical terms. Test competing effective dates and cross-account denials. Add scoped audit search beyond the latest 50.
2. Implement configurable reminder scheduling and deduplication in isolated storage. Keep external sends disabled. Add paid renewal reconciliation, approved grace and cancellation rules and failure recovery.
3. Coordinate Studio usage, allocation and quota contracts with Agent 2 before implementing workspace entitlement decisions. Preserve funded site rights. Continue customer offline recovery and the ordered work.csv queue.
4. Obtain approved operator enrollment, MFA, role and retention policies, commercial terms, Cashfree registration and isolated hosted bindings. Last hosted attempt lacked Wrangler authentication and proxy access. No production changes or formal acceptance.
