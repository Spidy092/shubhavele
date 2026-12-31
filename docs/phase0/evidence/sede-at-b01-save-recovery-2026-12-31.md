# AT-B01 — ordinary local save interruption and recovery evidence

**31 December 2026 · Sede developer evidence · ordinary Customer only.** Controller assignment [#111 comment 8252479726](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8252479726), evidence reservation [#111 comment 8252572950](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8252572950). Integrated source baseline `8c7f7fa51d2263d0fc6fb5f3693b078fa9e99cae`. This candidate adds only a reproducible native test and this evidence receipt; no implementation or formal register changes.

## Actual observations

New coherent local scenario uses the existing compiled ordinary app, native Worker/D1, an isolated capture-mail fixture, a fictional verified owner and two independently signed-in browser contexts. All production/service egress is denied. The only injected fault is the first ordinary save transport failure before the request reaches the Worker; a later real successful acknowledgement is held after its D1 commit. No synthetic authority, entitlement or receipt is invented.

| Criterion | Direct native observation |
| --- | --- |
| Unsaved and saving distinct | Edit changes the existing title to Unsaved changes; first PUT pending shows Saving… and the displayed confirmed version remains 1. Exact D1 snapshot unchanged. |
| Failure retains prior confirmed version and original dirty tab | Abort the first PUT before it reaches Worker; Not saved, Retry, in-tab edit explanation and exact prior confirmed version 1 remain; no new D1 commit. A real browser beforeunload prompt is canceled and the dirty original tab remains intact. |
| Independent context before recovery | A separate browser context signs in with the same fictional verified owner using the native account flow and opens exactly the prior server-confirmed v1. The unsaved title remains only in the first tab, as the UI disclosed. No automatic retry occurred while the second context opened. |
| Explicit recovery, no false acknowledgement | Retry sends the identical v1 snapshot and creates exactly one genuine D1 v2. Hold the original successful response: the client still reports Saving… and confirmed v1, while Worker/D1 holds exact v2. Only release of the actual response shows Saved v2. |
| Reopen after recovery | First context opens the same invitation anew and second context reloads its exact URL. Both show the exact confirmed v2 title and Saved status. One invitation, two PUT attempts, exactly one new revision; zero payment, entitlement, publication, preview grant and media rows; zero unexpected browser/Worker requests. |

This demonstrates local behavior and logical second-browser isolation, **not** a physical second device, hosted identity/session, real network/device matrix, or full scenario acceptance. The declarative recovery policy is tab-scoped for unacknowledged work; no cross-device local unsaved recovery is claimed. Controller must judge remaining formal gates.

## Reproduction and results

Local checked-out source and locked dependencies: Node 24.24.0, npm ci with writable local cache, actual Chromium 158.0.8127.0 using an npm-distributed executable. The Playwright pinned 159 browser CDN returned 403; this is a native alternative browser receipt, not pinned-browser equivalence. Actual apex build on exact baseline: 43 pages.

From repository root (set LOCAL_CHROMIUM to the actual designated Chromium executable):

```sh
npm ci --ignore-scripts --no-audit --no-fund
SHUBHAVELE_PAGES_SITE_TARGET=apex ASTRO_TELEMETRY_DISABLED=1 npm run build
LOCAL_CHROMIUM="$LOCAL_CHROMIUM" CUSTOMER_NATIVE_DIST="$PWD/dist" node --test --test-concurrency=1 \
  tests/customer-native-save-receipt-integrity.browser.mjs \
  tests/customer-native-draft-open-read-recovery.browser.mjs \
  tests/customer-private-preview-native-held-save.browser.mjs \
  tests/customer-create-confirmed-detail-recovery.browser.mjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE="$LOCAL_CHROMIUM" npm test -- \
  tests/guest-naadu-valid-save-receipt.spec.ts --workers=1
LOCAL_CHROMIUM="$LOCAL_CHROMIUM" node --test --test-concurrency=1 \
  tests/customer-at-b01-native-save-interruption.browser.mjs
```

- Existing actual ordinary Worker/D1 suite 6/6 passed, no skips: held confirmed-create detail (#949), held existing detail (#891), canonical and faulted Save acknowledgements (three structural/media/pin cases) and held private-preview save (#895).
- Current guest-local receipt / Web Lock suite (#699 plus later corrections) 5/5 passed, no skips; no false local ACK while newer edit waits, validation/quota boundaries.
- Added coherent actual ordinary interruption + recovery + two-context reopen: 1/1 passed, no skips. The first diagnostic observed v1→failed v1→confirmed v2, one new version, two browser save attempts, two independently signed-in contexts, canceled dirty navigation. No implementation defect observed in the tested path.

**12/12 focused native cases, 0 skips.** No new product behavior, real account/data, provider, payment, live database, deployment or formal acceptance here. No unrelated scenario credit.
