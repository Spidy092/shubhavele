# Ivory Editorial — bundled editorial typefaces and multilingual names

Scope: UX-01, existing catalogue sample `/invitations/ivory-editorial/`. The approved sample layout, original artwork references, animation, controls, colors, copy and product runtime remain unchanged. No customer data, audio playback, publishing, network/provider action or commerce is involved.

## Exact rendered typography defect

Original CSS blob `45b4bc79bb6471bc7a06dee5b75318a91fc13f04` declares `Cormorant Garamond` and `DM Sans`, but existing Base imports `@fontsource-variable/cormorant-garamond` and `@fontsource-variable/dm-sans` (both locked 5.3.0), with actual @font-face families `Cormorant Garamond Variable` and `DM Sans Variable`. Base also imports the existing Kannada face `Noto Sans Kannada` (locked 5.3.0). Browser CDP CSS.getPlatformFontsForNode measures actual glyphs, not merely CSS declarations. Before the correction, at 320/390/1440, default and long Latin names used system Cormorant Garamond (isCustomFont=false), masthead labels system DM Sans (false), and the fictional Kannada name system Noto Sans Kannada (false). The same existing family was installed on this test machine, so this proves a bundled-font selection defect rather than claiming that these screenshots show a Georgia fallback on every machine. Original browser regression RED (0/1), with baseline valid geometry.

Correct exactly the two CSS family variables to reference the existing locally bundled variable faces, Kannada fallback, and conventional platform fallbacks. No additional fonts or assets, markup, animation, sizing or other stylesheet rule are changed.

## Executed browser evidence

Exact source components matched: Invitation.astro `87b44c5e...`, demo.json `66b90840...`, personalization.ts `e9158e09...`; original CSS as above. Actual scoped Astro 7.4.13 build succeeded (one existing invitation sample). Local Chromium 158.0.8127.0 rendered the existing sample route and its tab-only fictional personalization at all three widths. Browser network requests were intercepted and fulfilled only from local generated static files; external and audio requests blocked, none observed. The original picture rasters were not locally materialized following computer restart, so this proves text geometry/typeface and controls only, not art fidelity. No artwork substituted.

Corrected GREEN **1/1**, 6.28s including three widths. Native CDP observed all four requested nodes using custom bundled Cormorant Garamond, DM Sans and Noto Sans Kannada glyphs. Phone default names fit in two lines, mixed fictional long Kannada/Latin names in three. Widths 320/390/1440 had no document or heading overflow; full names stayed inside hero. Art container heights after long names ~392/392/695px, so the existing art slot remains available. Reduced-motion leaf and page controls stayed hidden, ticker had no animation. Six local screenshots inspected only for type and geometry, not artwork. This is not a full visual acceptance or launch claim.

Run after local Astro build (no live access):

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
  node --test tests/ivory-editorial-typography.browser.mjs
```

Optional IVORY_VISUAL_CAPTURE points to a local directory for synthetic visual evidence.
