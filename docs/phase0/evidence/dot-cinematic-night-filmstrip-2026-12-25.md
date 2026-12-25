# Cinematic Night: native story filmstrip accessibility

Source checkpoint, 25 December 2026. Coordination issue #111, comment 8071309709. Base `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`.

## Verified source defect

The original invitation rendered three fictional story milestones in a focusable filmstrip with drag-only guidance. The viewport used `overflow:hidden` plus a max-content flex strip, so content beyond the viewport had no native horizontal browsing when scripts were disabled. The script bound horizontal transforms to vertical scrolling and pointer drag regardless of the reduced-motion setting; disabling CSS animations did not disable those script transforms.

The existing-site browser owner separately observed drag-only guidance and all three cards visible at the desktop viewport. Narrow/reduced/no-script rendering was not exercised in that browser observation.

## Change

- Keep the existing filmstrip, three milestones, card styling, responsive widths, and focus style; make its viewport natively horizontally scrollable in all modes.
- Retain the focusable named group, link visible help with `aria-describedby`, and explain sideways scrolling and directional arrow keys.
- Remove the filmstrip-only automatic transform and pointer-capture code. Native scrolling replaces custom drag/vertical-scroll movement rather than layering two mechanisms; the existing curtain, credits and decorative motion stay unchanged.
- No shared code, design artwork, text of the milestones, media, audio, event data, backend, account or publishing changes.

## Focused source regression

`tests/dot-cinematic-night-filmstrip.test.mjs` holds three source-level checks. The same assertion bodies executed against the exact source strings in a JavaScript isolate, using equivalent match/doesNotMatch/ok assertions: original 0/3, candidate 3/3. Both original blobs were read at the pinned base: invitation `0daa837fddaa22e45aedebe63780d11ee32a5b3f`, CSS `da8e2febe0af0ab00c386f963978c968bb724179`. This is source-contract evidence, not a Node runner, compiled Astro, browser, accessibility certification or live deployment receipt.

A full browser follow-up should confirm first/last milestone reachability using focus/arrow keys, touch and scrollbar at narrow width, default/reduced-motion and JavaScript-disabled views; confirm visible focus and no trapping. No test copy or external provider use was performed. No deployment.

Rollback: revert this isolated change after review; no data migration or shared service changes.
