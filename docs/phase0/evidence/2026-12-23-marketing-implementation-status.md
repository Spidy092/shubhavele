# Marketing acceptance register — 23 December 2026

Baseline `24de00928771847bd5504454bfbbd4354998f178`; integrated client preference, synthetic intake/milestone/withdrawal, provider outbox and privacy QA patches. Original 171 IDs and 129 scenarios are unchanged. These twelve additional requirements are not formally accepted and **no live optional tracking is enabled**.

| ID | Local implementation / evidence | Still required before acceptance |
|---|---|---|
| MKT-01 | Separate default-off analytics/marketing choices; local consent unit and browser checks | Approved production notice, live build enablement and hosted verification |
| MKT-02 | Versioned consent states, cross-tab and withdrawal tests, local attribution erasure | Final cookie/processor inventory, retention and withdrawal SLA |
| MKT-03 | Broad allowlisted arrival classification; rejects click IDs and raw URL/referrers | Approved campaign taxonomy and first/last-touch reporting policy |
| MKT-04 | Explicit local client events and allowed synthetic intake schema | Actual customer flow instrumentation with reviewed consent and event allowlist |
| MKT-05 | Scoped frontend + collector exclusion, no-JS referrer guard tested | Verify all live hosts/guest/private routes and platform log minimization |
| MKT-06 | SQLite synthetic intake, duplicate, historical consent, withdrawal after restart tests | Durable hosted collector, consent authority/storage, access and operational cleanup |
| MKT-07 | Google mapping/consent fencing using mock transport | Actual approved destinations, Basic Consent Mode, network/tag verification |
| MKT-08 | Meta mock mapping/dedup, per-provider withdrawal fence | Actual approved dataset/Pixel/CAPI, fields, provider tests |
| MKT-09 | Authoritative synthetic signup/publication and verified sandbox receipt matching | Real hosted auth/publication, Cashfree provider verification remains deferred |
| MKT-10 | Existing offline aggregate report plus purpose separation tests | Production reports, approved taxonomy, real platform spend/denominators |
| MKT-11 | Default off, strict scope/schema, no private content or credentials | Owner legal information/policy approval, retention, processor governance |
| MKT-12 | Independent local browser and mock integration checks; root reran combined unit suite | Hosted consent lifecycle, independent network and provider checks before enabling |

Root integration executed:
```sh
node --test tests/local-consent.test.mjs tests/synthetic-marketing-intake.test.mjs tests/synthetic-marketing-milestones.test.mjs tests/marketing-purpose-journey.test.mjs tools/marketing-attribution/tests/*.test.mjs
```
42 passed, 0 failed, 0 skipped (includes latest local withdrawal sweep; do not add agent reruns as distinct tests). Prior independent QA covered browser coverage and a Workerd static-header check, documented in `marketing-consent-qa.md`. The final two sweep tests were run in the combined root suite; no provider credentials or real events were used. All new collecting and delivery adapters remain explicitly synthetic or mock-only. No payment, provider tag or tracking approval is implied.
