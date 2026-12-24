# Naadu catalogue demo — enlarged gallery accessibility

Source-only correction to the existing real catalogue sample route `/invitations/naadu/`, supporting UX-01. It is not the generic customer snapshot renderer, does not complete a template, and changes no paid or frozen snapshot bytes, design versions, artwork, sound, customer data or release flags.

## Actual reproduction and narrow fix

Exact existing component `src/templates/naadu/Invitation.astro` 7622fd62eb92261dfbf57269a68a0dd7ee99a8ed and styles `src/templates/naadu/styles.css` 2829733f566bfb0a68161ff7602325f16ead0adf were built with their original dependencies. Actual Chromium at 320px opens gallery photograph 2/3 from the real story carousel via Enter, initially focuses Close, then Tab escapes the full-screen overlay despite its modal ARIA declaration. RED 0/1; expected focus inside, received false. The previous overlay only handled Escape and arrow keys, without a tab boundary or actual modal inertness.

Existing sample gallery now uses native modal dialog top layer, preserving the three photograph controls, caption and artwork contract. Browser-modal semantics make background controls inert, and explicit forward/backward tab cycling keeps all three action buttons in the dialog. Dialog arrow keys navigate without scrolling the background, Escape / Close / backdrop return focus to the opening thumbnail, and scroll is locked only while open then restored to its previous inline value. Visible keyboard focus ring; 44px minimum touch controls retained; count is politely announced. Native no-JS schedule and existing reduced-motion opening remain unchanged. No autoplay, no additional script dependency, no media bytes added.

Primary guidance verified 2026-12-24 UTC: [WAI-ARIA APG Modal Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) and [HTML dialog element](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-dialog-element). Native modal inertness plus explicit cycling follows the prescribed keyboard interaction and activation-focus return. No claim of WCAG certification.

## Executed verification

Exact-source scoped local Astro build of the actual Naadu component and sample data succeeded. All 15 original dependency/source blobs were matched to main; no remote artwork or audio fetched. Four existing local Naadu art files were available and used unchanged; the three original gallery photo rasters were not locally materialized, so this was a real control/interaction/browser layout check, not a gallery-image visual fidelity approval. The local server denied any audio path; new browser regression aborts external origins and audio requests.

- New real Playwright Chromium regression **6/6 (13.0s)** at 320, 360, 390, 768, 1440px; includes reduced/no-preference motion modes, real pointer and keyboard, programmatic attempt to focus background denied, repeat Tab and Shift+Tab cycle, real arrow navigation, three 44px controls within viewport, background wheel scroll unchanged, Escape / close pointer / backdrop return exact focus and restore original overflow, actual 390px touch context opens/navigates/closes. No music activation.
- Original unchanged `tests/naadu-mobile-opening.spec.ts` b24cb05b2157147c7ef84b2c8c12c0e9e920fa94 **3/3 (14.8s)**: actual 320×568 no auto-opening; manual ticket, replay and details focus; 390 reduced-motion manual skip/replay; no-JS direct details and directions link.
- Run with the project's normal local static preview: `npx playwright test tests/naadu-gallery-access.spec.ts tests/naadu-mobile-opening.spec.ts`. Independent review and full build/release still required; physical phone/screen-reader and cross-engine tests not executed.

Scope: two existing sample template source files, new regression, this evidence only. Generic customer V1/V4 and reviewed v5 story remain intact; no app routes/API/schema/assets changed. Do not infer completion or release from this local result.
