# Customer verification · 2 January 2027

174 local checks passed across 22 scenario groups. Each count covers the test files in the [scenario runner](https://github.com/Spidy092/shubhavele/blob/main/tools/rehearsal/customer-scenarios.mjs). The functional groups ran across successive builds. The final card-loading change was checked separately with native owner isolation, page-hide recovery, formal editing, planning, dashboard fonts and mounted payment tests. Individual suites can include additional regression checks. These results do not close hosted or manual acceptance.

| Scenario | Passed | Coverage and limits |
|---|---:|---|
| AT-A01 | 3 | Catalogue, owner save, reopen and preview for 28 launch designs. Two category demos and publication flows. F03 separately covers all 29 public renderers. |
| AT-A02 | 2 | Naadu V1 capability validation and invalid edit recovery. Exhaustive controls across all designs remain unverified. |
| AT-A03 | 2 | Optional fields, image replacement and republishing. Full font and palette coverage remains unverified. |
| AT-A05 | 4 | Section order, focus and persistence with pointer, keyboard and emulated touch. Physical touch remains unverified. |
| AT-A07 | 5 | Unpaid design switch, cancellation, recovery, restore and version-specific comparison. The switch uses a local feature flag. |
| AT-B01 | 2 | Interrupted saves and reloads across two isolated browser contexts. These were on one computer. |
| AT-C01 | 22 | Checkout tampering and strict server status reads using test fixtures. |
| AT-C05 | 45 | Publication failure, paid-state retention and retry using fixtures. No external hosting outage was induced. |
| AT-C08 | 8 | Price and template changes, quote pinning and unpaid fences. External delayed captures remain unverified. |
| AT-E01 | 3 | Reservation collisions and an isolated delivery Worker using local D1 and R2. No public DNS was changed. |
| AT-E02 | 1 | Same guest URL and QR after title and date changes. The paid template-switch case remains unverified. |
| AT-E03 | 7 | Alias rename and retirement rules in the ledger and local delivery. Public routing and the full rename UI remain unverified. |
| AT-E04 | 11 | Local ownership, competing claim and simulated DNS and TLS states. No live DNS or certificate was provisioned. |
| AT-E05 | 3 | Domain revocation, fallback and isolation in fixtures. No real domain was transferred. |
| AT-E06 | 12 | Expiry and grace controls against local dates. No commercial renewal or destructive deletion was performed. |
| AT-E07 | 18 | Postponement, cancellation and calendar projections. Full paid publication of each transition remains unverified. |
| AT-F01 | 3 | Mixed script layout and text preservation, plus published wording in F03. No human translation review. |
| AT-F02 | 10 | Time zones, DST and ceremony display. Full calendar client interoperability remains unverified. |
| AT-F03 | 1 | Independent signed-out static delivery across 29 designs including mixed scripts. One delayed Naadu page with missing artwork at three widths. |
| AT-F04 | 10 | Reduced motion, interruption, blocked artwork, disabled canvas and scriptless fallback. Audio on physical devices remains unverified. |
| AT-F05 | 1 | Keyboard owner flow through preview and sign-out, plus F03 guest navigation. Real screen-reader and full touch checkout still need verification. |
| AT-F06 | 1 | Five cold runs per profile and route. Performance measurements below. |

## Cold browser measurements

Chromium, 390 × 844 mobile viewport, 4× CPU slowdown, 150 ms latency, 200,000 bytes/s down and 93,750 bytes/s up. Desktop control used 1440 × 900 without throttling. The existing lab blocks images and media, disables caching and requests reduced motion. Measurements exclude field network conditions, real artwork transfer and physical hardware. Event timing measures one interaction per interactive route. It does not establish field INP.

| Profile | Route | Median LCP (ms) | Worst LCP (ms) | Worst CLS | Worst interaction (ms) |
|---|---|---:|---:|---:|---:|
| mobile-engineering | catalogue | 1240 | 1280 | 0.0466 | 88 |
| mobile-engineering | dashboard-editor | 2260 | 2424 | 0.0598 | 64 |
| mobile-engineering | private-preview | 264 | 276 | 0.0000 | — |
| desktop-unthrottled-control | catalogue | 204 | 208 | 0.1404 | 32 |
| desktop-unthrottled-control | dashboard-editor | 344 | 400 | 0.1630 | 40 |
| desktop-unthrottled-control | private-preview | 100 | 104 | 0.0000 | — |

The mobile run met every measured budget. Desktop control CLS exceeded 0.1 for the catalogue and dashboard. The existing lab applies its pass criteria to mobile only.

Lab targets are 2,500 ms for LCP, 0.1 for CLS and 200 ms for the interaction proxy.

The earlier 6,536 ms mobile dashboard median was collected under concurrent test load. The first isolated pre-change dashboard trace measured 4,232 ms. These are different baselines.

Run `npm run test:customer:scenarios` after `npm ci` and installing Playwright Chromium. Use `npm run test:customer:scenarios -- F06` for the isolated benchmark. The payment and domain regression suites use test fixtures. No live money or domain changes occurred.
