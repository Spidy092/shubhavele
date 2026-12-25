# Kalyanam: retain keyboard focus after guest opening

26 December 2026. Issue #111 reservation comment 8073610103. Exact parent `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`; original invitation blob `7d5d750b36bd6cd46dd11845002bb742cdaa4f4f`; unchanged style blob `e5b76b262c75fa15a47557557f053ea56fcdbbb3`.

## Source defect

The local opening handler captures whether focus was on the retiring cover, then attempts to focus the existing opening button in both successful-open paths. However, the existing opened-state CSS explicitly applies `display: none` to that button as soon as the scene is opened. Attempting to focus a hidden control can leave the guest without a useful keyboard position. The animated callback additionally attempted that old focus target even if the guest had moved elsewhere during the delay.

## Isolated correction

- Make the existing visible invitation heading programmatically focusable with `tabindex="-1"` and select that heading in the existing local handler.
- On successful opening, restore focus to the heading without scrolling only if the retiring cover owned focus and the current active element is still on that cover or the document body (which can receive focus when the cover is hidden). Do not autofocus initial state or override focus moved to a different control.
- Keep existing instant/keyboard/reduced-motion/skipped behavior, 1080ms animated close delay, body lock/unlock, replay, visible focus CSS, content, artwork, media/music and all links unchanged.

## Synthetic source regression

The five assertion bodies in `tests/dot-kalyanam-opening-focus.test.mjs` were executed with exact source strings from the parent and candidate in a JavaScript isolate using equivalent read/assert/test adapters. The actual local `applyCoverState` body ran against synthetic focusable objects, a timer queue, and a model of the unchanged CSS-hidden old opening button. No real document or browser was involved. Baseline 1/5; candidate 5/5:

- Focusable heading source contract.
- Reduced/keyboard/skipped successful open, including a focused cover child, restores focus.
- Delayed 1080ms close and body-focus fallback preserve intended focus.
- Focus moved elsewhere during the animation is not redirected.
- Existing initial state, originally unrelated focus and replay behavior remain intact.

This is source-level synthetic evidence, not a real browser focus/visibility receipt, compiled Astro or assistive technology acceptance. The browser owner may verify the existing site's old behavior separately; the candidate needs a real keyboard/reduced-motion/animated check after the authorized integration. No new test copy, deployed edit, protected operation, actual share, provider or customer data. Normal CI and independent peer review required. Rollback is an isolated revert.
