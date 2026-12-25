# Dot E · Public showcase rotation control (developer candidate)
    
**Date:** 25 December 2026 UTC. **Base:** `b98f55c901ab30599a2a3f4b06324dca464b2d53`. **Scope:** REQ-062 / UX-01 / CU-01. Coordination reservation: [#111](https://github.com/Spidy092/shubhavele/issues/111). This is source work only, not acceptance or a release receipt.

## Reproduced gap and decision boundary

The approved House Lights homepage showcase rotates continuously on load in normal-motion browsers. Its prior stage hover, focus and drag holds were transient; arrows were available but there was no explicit stop that persisted once attention moved elsewhere. Its status was marked polite even during the automatic cycle. This was confirmed in the exact pinned carousel module and source-derived browser fixture.

The [W3C WCAG 2.2 guidance for SC 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html) (checked 25 December 2026) explains why moving content must be independently pausable when it auto-starts, runs for more than five seconds and is alongside other content; transient focus is not sufficient. The [W3C carousel design pattern](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/) (same access date) informed the first-in-tab-order rotation button, keyboard-entry stop and label reflecting the next action. This candidate does not claim complete WCAG conformance or full APG semantics for the 3D multi-card ring.

D03 approves English, Kannada and Hindi and configurable further languages; D09 and REQ-062 require usable support and accessible workflows. Existing English public copy, locale content, House Lights visual direction, logo, assets, fonts and routes remain unchanged apart from the new English rotation control. This is not a multilingual translation approval or change to commercial/owner decisions.

## Implementation

- A native button using the existing showcase control class appears before carousel cards when rotation is active. Its visible/accessibility name indicates Pause rotation or Play rotation. No shared CSS, asset or router changes.
- Explicit pause persists through pointer/focus departures, drag and previous/next actions. A keyboard focus entering the showcase stops auto-rotation until explicit play; arrow focus is held while operating controls. Existing hover delay remains.
- Automatic status updates are not live-announced; manual navigation sets the current status to polite. No claim that a particular assistive technology speaks a given message without testing it.
- Reduced-motion and scriptless static layouts retain all links and hide rotation controls. If the preference changes while the control is focused, focus is moved to the current static card.

## Developer verification

Local private repository cloning failed because GitHub CLI was unauthenticated in this isolated executor. The authorized GitHub connector retrieved the exact pinned source files. No credentials were requested or exposed. The system Chromium path was broken and its Playwright CDN install was blocked. The fixture therefore used scratch-only portable Chromium `@sparticuz/chromium@158.0.1` with installed Playwright 1.62.1 and Node 24.24.0; none of those test packages were added to the repository.

The local harness extracted the actual showcase section from each Astro source, expanded the existing map markup into 29 fictional cards, substituted synthetic local data-image art, inlined the exact existing `base.css` and `home.css`, and stripped types from the original/candidate carousel module with Node before executing in an isolated Chromium document. Header/preceding/next links were synthetic so focus could enter and leave. It was **not** the complete Astro homepage, actual art/font render, a screen reader session, deployed verification, or the pinned Playwright test run.

| Check | Observed result |
|---|---|
| Baseline normal-motion fixture | Over 5.2s angle changed from -0.621° to -12.931°; no explicit pause control; live status polite. |
| Candidate keyboard | First showcase tab stopped automatic rotation. Angle held at -0.621° during 3.5s away; next stepped to -12.414° and remained still another 3.5s away; explicit play resumed to -16.759°. Manual/live status mode changed as expected. |
| Candidate pointer | Explicit pause remained still after pointer/focus departure for 3.5s; Play resumed. |
| Reflow and target | 320, 360, 390, 768, 1440 CSS-pixel fixture widths: no horizontal overflow, 117.34 × 44 CSS-pixel pause button at all five widths, focused control present. Captures inspected at 320px used synthetic art and system fallbacks. |
| Preference change | Mid-visit reduced motion hid both rotation control groups, removed carousel mode and restored focus to a static card. All 29 links retained. |
| No JavaScript | Both rotation-control states remained hidden, all 29 fixture links retained. |
| Static TypeScript | Repository-pinned TypeScript 6.0.3, standalone strict `--noEmit --target ES2022 --lib DOM,DOM.Iterable,ES2022 --skipLibCheck` on candidate module succeeded; new spec syntax parsed after Node type stripping. |

The browser harness executed ten recorded check groups (including the baseline and the five individual widths) successfully. The full homepage spec has eight tests and is committed for independent verification; full repository check, build, existing carousel regression, new actual-route suite, axe/screen-reader review, local fonts and actual artwork, 200% text scaling and real devices are not verified. No template design, translation or project-wide acceptance status is changed.

## Independent review and rollback

With an authorized full checkout, fetch the current main and candidate, verify exact revisions and use pinned dependencies. Run:

```sh
npm ci
bash scripts/ph0/run.sh
npm run check
npm run build
npx playwright test tests/carousel.spec.ts tests/public-showcase-motion.spec.ts
```

Inspect real route captures at all five widths; test screen reader and keyboard/focus after Play and on reduced-motion changes. Confirm decorative motion elsewhere on the homepage independently before declaring overall SC 2.2.2 acceptance. Check owner direction and new commits again. No production changes, shared registers, paid services or deployment performed. Revert this isolated candidate if review fails; existing motion and static fallbacks are otherwise unchanged.
