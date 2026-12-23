# Shubhavele local integrated evidence map

Use `bash scripts/ph0/full.sh` on a clean review checkout with the pinned
root/Studio dependencies, OpenSSL and Playwright browsers. These are isolated tests,
not a deployment or one end-to-end hosted transaction. Each flow has its
own fixture identity and store.

| Boundary | Command / source used by the full runner |
|---|---|
| Customer sign-up, local draft claim and preview, paid publishing and same-link republish | `npm run test:customer` includes `tests/customer-journey.workerd.mjs`; native local auth/D1/R2, Cashfree mocked. |
| Catalogue → owner claim → synthetic TEST provider return → frozen signed-out invitation | `node --test tests/catalogue-owner-browser.test.mjs` uses the compiled Astro site and native Workerd/D1/R2; only the gateway, SDK and email delivery are simulated. |
| Reopen an owned draft outside the recent list; preserve same denial for another account and a missing ID | `node --test tests/owner-editor-deep-links.browser.test.mjs` uses compiled Studio, local Workerd/D1 and synthetic sessions. |
| Real local verification/session gate before purchased studio activation | `node --test tests/studio-auth-boundary.workerd.test.mjs`; Better Auth with local email fixture, not actual provider mail. |
| Actual team/owner desk, link issuance and private couple approval → exact-file receipt | `staff-browser.cjs` via `phase8-local.sh`; same-origin local fixture, no live provider. |
| Separate invitation/photo approvals and workspaces; approved selection pin and immutable layout | Four focused Workerd/D1 tests via `phase8-local.sh`; album pin/layout use opt-in fixture schemas. |
| Anonymous **fictional** operation receipts, retries, transfers and active/expired hosting | `node --test tests/funnel-report.test.mjs` exercises the explicitly enabled offline CLI; not event collection. [Contract and residual requirements](../../docs/phase0/evidence/offline-funnel-rehearsal.md). |
| Correct PDF after two-page export starts and UI changes revision | `pdf-revision.browser.cjs` via `phase8-local.sh`; local browser only, not a print-lab sample. |

Run just complementary cases with `bash scripts/ph0/phase8-local.sh`;
`--plan` lists commands without running them. Use an installed Playwright
Chromium or set `CHROME_BINARY`. Set `SHUBHAVELE_QA_PDF_DIR` to an approved
local evidence folder to retain the synthetic PDF. Keep per-command exit
status and the checkout SHA in the evidence log; a missing dependency is
a local failure, not a skipped or passed product check.

For hosted pilot approval, still verify mail/Google (when enabled), actual
Cashfree TEST checkout and webhook, exact paid guest-link preview parity,
isolated restore with current denials and operator/loss scenarios, access and
accessibility on physical devices, and print-lab output. Never enable money,
switch routing or mark those gates passed based on this runner.
