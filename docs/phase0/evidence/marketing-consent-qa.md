# Private marketing evidence, 2026-12-23

Reviewed scope: MKT-01 through MKT-12, recorded separately from the original 171 requirements. The checked review branch head was `f43b97903cf37ab4488df681142237ce1c81eac7`. This report and its tests do not authorize analytics, advertising, a provider-specific purpose, a retention period, a production change or a deployment.

## Four independent cross-module cases

Run `node --test tests/marketing-purpose-journey.test.mjs` after applying the three local-only workstreams. Uses actual consent module, first-party SQLite intake and attribution outbox, and read-only query against a disposable database created from the repository's payment migration. No HTTP collector, provider tag, external socket or real payment. Identifiers, approvals, tenant and records are fictional; the separate purpose authority is injected, not implied by the browser's checkbox.

- Absent/rejected preferences cannot count actions or read an arrival. Analytics-only counts high-level actions and does not inspect source. Marketing-only produces only bounded attribution and cannot silently count the user. Withdrawing clears that tab's attribution; the sole persisted value is the versioned preference flags, not events or a campaign string. An ambiguous repeated source and freeform campaign do not survive as strings. The active-surface gate excludes protected guest, Studio, authentication-return and preview-token routes.
- A customer pressing a public checkout button is not a purchase. An opt-out, protected surface and extraneous raw URL are held. Two retries of one accepted event produce one measurement. With a late Meta-specific grant, the earlier event still cannot be projected. A new eligible event produces two **in-memory mock** representations (same name and ID), not two purchases.
- Server purchase screen and callback alone are insufficient. A captured amount different from the paid order cannot confirm. Matching order, capture, entitlement, consent and tenant let the server confirm once. A noncanonical event ID is held even on the first attempt; repeating the authentic event cannot duplicate the conversion. Ads-only is not measurement consent. Withdrawal between claim and delivery prevents the pending projection.
- A measured and ads-consented synthetic purchase from the real payment schema produces one Google mock without personalization, never Meta on the basis of a later grant. Projected transaction ID is the opaque event key, not an order, receipt, person or tenant ID.

Observed: 4/4 independent cases, 16/16 intake and authoritative milestone cases, 16/16 mock-outbox and operational cases, 5/5 client cases including actual Chromium against the local Astro page. Additional independent static privacy regression: 1/1. These are 42 executed tests, not 42 requirements, actual sends or production acceptances.

Tested candidate SHA-256:
- Browser choice and local attribution: `1589c610e8447e2a50883f4d7fc05e84c88a1d921178a01d1e81478b9dc9bc05`
- Intake: `e48900c8758057d40e5f1b6e683f289ee0f2bfeb93d5fe7ce16d7c73448869b3`; collection-time consent layer `79d628fa68da2c71acfad89deb8477d7054ecb7ff4dcd5529232bfec5f37728b`
- Provider mock/outbox: `f4edfa822bf3ca57d79b5b3af3087c584bca926eb6da763bdca21514fa8744b2`

Additional tested layers: authoritative signup/publication/canonical-receipt patch 4d3dd4f8e1627a9efbb378f6f3fc1598fef43d1b4a0f185e921123015116da44; provider-specific withdrawal operations 96701214fd826dc6fcecb0e69007e675683267a1ffc29b051baf4867c946527b. The trusted fixture reads the event key from the verified billing receipt, never from what the browser supplies. The per-provider time-of-milestone proof is distinct from later collection consent.

## Pre-consent Referrer propagation

Even without analytics or JavaScript, same-origin subresource requests can carry the full referring document URL, including a campaign query. The baseline review tree did not contain a Pages `public/_headers` policy. The new exact root and two public catalogue-prefix rules send only the origin in a Referer; no API or application route or auth/POST request policy was changed. This does **not** remove query strings from the original inbound URL, browser history or provider logs. Access logs, retention and URL policies at every infrastructure hop need a separate decision; this is not a blanket privacy guarantee.

`node --test tests/marketing-referrer.browser.mjs`: local Cloudflare static assets runtime (Miniflare 5.20261210.0) plus Chromium 390 px, scripts disabled. The emulator serves actual HTTP headers from the repository's `public/_headers` to a synthetic catalogue; Chromium requests both CSS and SVG. Root, Save the Date and invitation demo reduce their Referer to origin; an untouched positive control retains its synthetic query. Missing header baseline was red, scoped fix green. The runner can use `SHUBHAVELE_MINIFLARE_PATH` and `CHROME_BINARY` to select binaries. The alternative Wrangler CLI emulator was unavailable here due to interface enumeration; direct Miniflare plus loopback served the green run. No Cloudflare network or real attribution value was used. References checked 2026-12-23: [Cloudflare static response headers](https://developers.cloudflare.com/pages/configuration/headers/) and [Referrer-Policy behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referrer-Policy).

## Not established

No live Google/Meta tag, marketing account, Pixel, CAPI, attribution provider API or application intake endpoint is configured or used. The browser does not export its editor interactions or grant vendor-specific permission. Do not connect that UI directly to ads; a separately disclosed and versioned preference authority, verified route boundary and real withdrawal path would be required. The SQL entitlement/capture fixture is not a Cashfree sandbox call. Approved policy copy and retention, real data rights requests, hosted final-origin coverage and any authorized provider test remain unverified. Missing/refused consent cannot establish a total visitor or consent-denial rate. No delegated data or opt-in appears out of thin air merely because a local test passed.
