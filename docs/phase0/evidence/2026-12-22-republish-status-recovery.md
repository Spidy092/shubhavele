# Phase 4: confirmation after an interrupted republish

Source base: `57b68a66c87a28f15b0532def5a10b9e78c1fbcd`. Scope: one studio UI recovery path under [REQ-053](../tickets/REQ-053.md) and [REQ-054](../tickets/REQ-054.md). No changes to payment, the Worker, price, release or hosting policy.

**Reproduced on the previous studio script:** when the response to a republish request was lost after the fixture queued an update, the studio did not check status and left the republish action available beside an old link. When the submit was acknowledged but the status request returned 503, the old link was still labeled as confirmed and the republish action was available. Both new browser cases failed on that source.

**Verified:** a lost response triggers one read of publishing status, not a second write. It keeps the idempotency key and uses the server’s current queue state. If status is unavailable, the existing URL stays accessible but is labeled as the last known link; further publishing is withheld, and keyboard focus moves to Check publishing status when it was on the publish action or returned to the page body. Recovery of status restores the current guest-link label without a payment or publish write. Publication, including bytes behind the URL, remains server-controlled.

- **12/12** studio Chromium cases, with the two targeted regressions and no skips. Loopback static extraction of the repository’s studio page, original base/studio CSS and JS, scripted API responses at 390 × 844. Both new tests assert one submit and zero checkout writes; the status-outage case also asserts recovery focus and the unchanged link.
- `node --test --test-name-pattern='Actual local R2 binding|local workerd: separate worker' tests/application.test.mjs tests/publication.workerd.test.mjs`: **2/2** selected local Workerd/D1/R2 checks, covering native delivery, same-link republish, conditional responses and withdrawal. Other cases not selected.
- `node --check public/app/studio.js` and `git diff --check` passed.

No real provider, deployment, hosted status outage, physical device, or full Astro build was run. This is a tested subcase, not a phase acceptance or launch decision.
