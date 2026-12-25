# Wave 4 I — static album layout geometry regression (2026-12-25)

Scope: test-only UX presentation checks; no production source changes. Exact base `eb31d6998eeb2652622494329ec813f5034c5e8b` includes merged #126. Existing stylesheet blob `045ddd92fae038c15bdfe7fc76431e962af6c1cd` unchanged. Reservation #111 comment 8063511487; fresh 25 open PR file lists showed no album overlap.

The prior static contrast fixture only renders two blank hero leaves. This adds deterministic coverage for the existing stylesheet's hero, mat, diptych, stack, trio and contact grid classes, using labelled fictional blank spans, never real images. The fixture is static HTML with all external requests aborted. No editor runtime, hosted album, approval, data access, storage, processing, authorization, or actual printing is exercised.

## Local developer result

Node v24.24.0, Playwright 1.65.1, scratch Chromium 158.0.8127.0. Exact test and unchanged CSS copied to isolated scratch, then run with:
```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test studio-source/album/layout-geometry-static.test.mjs
```
Result after strengthening the layout assertions: **1/1 test passed, 0 failed, 0 skipped, 5.79 s**. The test includes 30 variant/viewport combinations (six layouts at 320, 360, 390, 768, 1440 CSS pixels), element bounds and non-overlap, equal leaf widths and centred binding within 1 CSS px, expected arrangement pattern (mat inset, diptych columns, stack rows, tall trio and contact grid), no page horizontal overflow, deliberately overflowing local thumbnail strip at small widths that scrolls to the end, and sequence of 12 thumbnail buttons reached by native Tab. Blank frame spans are excluded from the tab order. Under reduced motion, computed transition is none and scroll behavior auto. The placeholder-element bounds, not glyph-level clipping, are measured.

No concrete production source defect was established; no CSS patch. Conditional outline clipping previously seen only with invented focusable full-bleed buttons remains unestablished on existing static markup. This is not actual editor/print/runtime/rights verification, AT/real-device, cross-browser or formal design approval. No deployment or new route.
