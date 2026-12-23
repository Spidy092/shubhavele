# Actual merged Naadu guest-first preview: focus/viewport regression

Base: main `37e68e18e8921365d8e9c492d7439b6bdcef554f`. The current locked product was exercised, not a substitute UI or prototype. All public and app source blobs and shared renderer dependencies were checked against this revision before testing.

## Verified defect (RED)

After entering three ceremonies and three optional sections, with one of each hidden/reordered, the keyboard Preview action opened the private iframe without moving focus or bringing it onscreen. At 320/360/390 it was below the viewport; at 768/1440 it was above the scrolled form. The button retained focus. Recovery and the correct preview contents were already working.

## Minimal fix (GREEN)

A heading makes the actual opened text preview identifiable, and explicit Back to editing returns focus to the invitation title. The heading receives focus and scrolls into view immediately when the preview opens, without a decorative smooth motion. Editing invalidates the old preview and its controls. No data, permissions, template rendering, account eligibility, booking, design, payment or consent semantics change.

Fresh final-host Astro build: 41 pages. Native Chromium + real locked local Workerd: new five-width test and unchanged locked-entry regression both passed (2/2). Evidence: at 320, 360, 390, 768, 1440, frame top was 145.5, 144.8, 145.2, 145.5, 71.7 px respectively, within an 820 px viewport, and focus was on the new heading. The keyboard can Tab to Back to editing, Enter, and immediately edit title. At all widths, exact local draft survives reload; hidden/reordered data remains out of preview; a simulated capability endpoint 503 preserves existing data without exposing sign-in, checkout or claiming. No third-party traffic, page errors, optional marketing panel, extra localStorage records or API mutations. Only GET capability requests. Browser/tablet emulation is not physical-device or screen-reader certification.

Run after a normal local build:
```sh
node --test tests/guest-merged-responsive.browser.mjs tests/locked-customer-entry.browser.mjs
```
