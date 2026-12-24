# Local customer image intake: reject structurally truncated JPEGs

Exact ordinary guest helper preimage 700cb4cc2683fd881a3362ecc6e044e3c2a1e81c, prior unit 0609dba08ae9f8091ef4df2546ef54c8ca1577c9 and real Chromium fixture 2ccac76977a833f8f3d80143f1ca5392d94289a1; all match main 8b61473c9a27584d7161ae0345eb88a8094d48db. REQ-027/UX-01 related image selection reliability; does not close entire requirement, authorize production rollout or alter paid invitation bytes.

## Actual defect reproduced

Current ordinary Naadu local-photo selector imports `src/studio/local-guest-images.mjs`; guest caller catches INVALID_IMAGE and already preserves the previous selection. The helper returned as soon as a JPEG SOF dimension header was found, never checked whether scan completion/EOI existed. In actual Chromium 158.0.8127.0 with a fictional 96×64 raster generated locally (Pillow baseline quality 83), **both** removing only the final EOI (4965→4963 bytes) and truncating to 85% (4220 bytes) resulted in `selected`, with 96×64 preview dimensions. The real browser decoder is tolerant and returned dimensions for truncated data. PNG and WebP already had end checks.

Before/after actual browser selection results:

| Case | Before | After |
|---|---|---|
| Baseline JPEG (4965 bytes) | 96×64 selected | 96×64 selected |
| JPEG without EOI (4963 bytes) | 96×64 selected | INVALID_IMAGE |
| 85% cut scan (4220 bytes) | 96×64 selected | INVALID_IMAGE |
| Progressive JPEG (4457 bytes) | 96×64 selected | 96×64 selected |
| Complete EXIF Orientation 6 (5045 bytes) | 64×96 selected | 64×96 selected |
| Complete primary image plus harmless trailing zero/FF padding | 96×64 selected | 96×64 selected |
| Complete primary image plus synthetic trailing metadata bytes | 96×64 selected | 96×64 selected |

## Narrow actual fix

The existing browser-local helper (not a new site, service or sandbox-only feature) now walks structural JPEG segments, SOF and at least one SOS entropy scan to a real EOI before preview object URL allocation. It skips length-delimited APP/COM contents (embedded EOI is not a primary EOI), handles FF00 stuffed entropy data, restart markers and multiple progressive scans, limits structural markers, and stays linear in bounded file bytes. Stops at first complete primary EOI, preserving previously compatible trailing padding/metadata rather than requiring the final two file bytes be EOI. Existing independent browser decode and dimensions/EXIF orientation checks remain. Still not a full entropy integrity decoder: a deliberately forged EOI inserted into an otherwise truncated scan can defeat structural-only checks and browser tolerance; no forensic completeness claim.

Existing PNG/WebP, file count/size/pixel limits, batch atomicity, object URL lifecycle and caller UI unchanged. Real invalid selection returns existing generic "Could not preview that selection" text; previous valid thumbnails remain, no new object URL or storage writes. No image uploaded, persisted, externally contacted or paid. No shared app/renderer route, database, snapshot, paid invitation or template visual changes. Release integration must run normal app build and verify actual browser local selection after independently reviewed merge.

## Executed evidence

```sh
node --test tests/local-guest-images.unit.mjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test tests/guest-jpeg-completeness.browser.mjs
CHROMIUM=/path/to/chromium node tests/guest-local-images.chromium.mjs
```

- Updated unit **11/11 passed**, including structural SOS+EOI, embedded APP fake EOI, header-only input denied, stuffed bytes/restart and trailing data compatibility, existing active selection unchanged on invalid bytes.
- Actual Chromium local file input **1/1 passed** (1.73s): valid baseline, progressive, EXIF orientation and trailer images, cut/noEOI/embedded APP EOI rejected before creating object URLs, mixed valid+invalid selection retains the prior valid Blob URL with no partial preview allocation, successful replacement revokes previous URL, input clears, no local/session/cookie storage or outside network. Test includes only small synthetic fixtures.
- Existing real Chromium local photo fixture passed native JPEG/PNG previews, discard/pagehide revocation, no HTTP/storage writes or account carryover.
- No physical device, real user data, server upload or hosted/live product verification performed. Documented exact source only; independent review before merge.

- Actual ordinary `/app/?template=naadu` scoped Astro build and real Playwright file-input product regression passed **1/1 (2.6s)** at 390px using actual signed-out guest client and renderer, synthetic API fixture only: valid JPEG thumbnail remains through both missing-EOI and 85% scan-cut failures, existing accessible error appears, input resets, underlying text draft remains byte-identical, actual preview retains the updated title and receives no local Blob photos. Zero API mutations or outside network. Run `npx playwright test tests/guest-jpeg-product.spec.ts` with the existing app static preview configuration, or an equivalent local fixture. Only the reviewed customer compatibility paths were built; not a full site production build.
