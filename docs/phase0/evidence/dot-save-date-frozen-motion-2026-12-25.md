# SYS-F · Frozen Save the Date motion and static fallback regression (25 December 2026 UTC)

**Baseline:** [80eb1b7a116bb6a3dd2552401226844d3734bc31](https://github.com/Spidy092/shubhavele/tree/80eb1b7a116bb6a3dd2552401226844d3734bc31). Scope REQ-062, UX-01.C/E/G and D18 evidence; #111 reservation [8062342304](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8062342304). New two-file test/evidence-only candidate. No renderer, editor, route, assets, fonts, product release or approval changes. All seven are pending D18 review.

## Why this is distinct

Merged #133 covered generic saved invitation no-script content across 29 designs. The existing `tests/save-date-private-lifecycle.workerd.test.mjs` covers all seven exact frozen Save-Date scenes in the native worker at five widths and reduced motion, long Kannada text, assets and scoped axe; its scriptless private preview and normal-motion skip case use Rose Post. This scoped regression checks all seven frozen v1 static details and exact basic motion state, with an explicit opt-in real Chromium matrix for script-off and standard-motion keyboard playback/skip/replay at all widths. It does not exercise public demo/editor motion interruption (separately reserved), private account or provider operations.

## Observed local evidence

Private source was fetched into an isolated fixture from authorized GitHub. Git blob matches:
- `workers/application/save-date/renderer-v1.mjs`: `16b9df4d2c634f56937bb71b7cbb58c65b50778a`
- `workers/application/save-date/renderer-v1-data.mjs`: `54673cd3791fafc0eea3197c188d8d17d2ccd0dc`
- `src/lib/save-date-draft-contract.mjs`: `b6590e720c14d69766453d300f9b1339f88646f2`

`node --test tests/dot-save-date-frozen-motion.browser.mjs` — **2/2 passed, 0 failed/skipped**, ~0.22s (two groups each loop all seven IDs). Static source assertions verify literal mixed-script full names, date/time markup, native skip destination and programmatically focusable heading, initially hidden play, live status marker, unique target, exact old HTML unchanged after new date/omitted city, and existing 15-member asset metadata. This is **markup evidence only**. A deterministic VM runs the actual frozen script with controlled fake DOM callbacks and timers: no automatic reveal, explicit play, skip settles/cancels, focus/scroll requested, replay returns to animated state, timer settles, and reduced-motion still has no scheduled motion. This is **not browser, real focus visibility, or timing/device evidence**.

## Browser blocker and next action

The approved cloud environment has a Chromium shim pointing at a missing executable. The team's one standard Playwright Chromium CDN download was rejected with HTTP 403; no alternative or duplicate installation attempted. **No Chromium result/capture or browser acceptance claimed.** An opt-in test is supplied but unexecuted:
`DOT_FROZEN_BROWSER=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE=<existing authorized Chromium> node --test tests/dot-save-date-frozen-motion.browser.mjs`
It exercises seven scenes × five widths (320,360,390,768,1440) × two JS states = 70 cases. The fixture serves exact frozen HTML on an intercepted synthetic origin, aborts all assets/external traffic, and intentionally excludes retained font/art bytes. Verify browser output, keyboard skip target, literal names/date, hidden city and lack of overflow, explicit opening and replay. Existing native worker full assets/rights/visual approvals and physical-device/AT review remain separate, as does the exact full repository build owned by Main Controller. Independently review fixture before treating its browser result as evidence.

Latest pre-publish refresh: main unchanged, 28 open PR changed-file lists inspected, no overlap with the two reserved paths. Main Controller remains serial merge owner. Rollback: revert the two new files only. No product source or live state mutation.
