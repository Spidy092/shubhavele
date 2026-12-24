# Cinematic Night — locally bundled premiere lettering

Scope: UX-01, existing catalogue sample `/invitations/cinematic-night/`. No artwork, scene, animation rules, sizing, palette, markup, guest data, audio playback, provider, payments or product renderer changes.

## Actual defect

Exact existing CSS blob `bfe21e7d787c18187ae31968fd35113fb59431a2`. Its intended Cormorant and DM Sans family names omit the "Variable" suffix used by Base's existing Fontsource imports; countdown specifies Barlow Condensed weight 400, whose existing locked package is not imported by this sample. All three packages are already pinned to 5.3.0. The existing `latin-400.css` provides the exact non-variable Barlow Condensed weight used by the countdown.

Native Chromium 158.0.8127.0 CDP CSS.getPlatformFontsForNode showed all actual glyphs in the sample heading, footer, details and countdown came from system faces `isCustomFont:false` at 320/390/1440px. The current test machine had these system families installed; this establishes dependence on device fonts, not a claim that every prior rendering fell back to Georgia. RED **0/1** (actual authored visual regression, 8.51s).

## Narrow correction and executed evidence

Use the actual already-bundled Cormorant Garamond Variable and DM Sans Variable families, existing Noto Sans Kannada fallback and conventional platform fallbacks. Add the existing Barlow Condensed Latin 400 CSS import, no additional dependency or art asset. Font sizes, style/weight, letter spacing, hero geometry and reduced-motion rules remain exactly as approved.

Scoped local Astro 7.4.13 build of actual sample (Invitation.astro `4013cabf...`, demo.json `01a753c8...`) succeeded. Corrected test GREEN **1/1 (5.53s)** across 320/390/1440px. CDP verified all three custom bundled font families used by actual rendered glyphs, including italic ampersand and condensed countdown digits. Document width and title/countdown bounds remained inside viewport, full default names visible. Reduced motion curtain hidden, glow and marquee animations none. Local visual screenshots inspected for typographic hierarchy only; existing raster artwork was unavailable after the computer reset and is not substituted or approved by this test. All external and audio requests denied, none observed; mock origin fulfilled only actual local static build bytes.

Run after a local static build:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
  node --test tests/cinematic-night-typography.browser.mjs
```

Optional CINEMA_VISUAL_CAPTURE retains synthetic sample screenshot evidence. This is a narrow verified typography correction, not full sample or product acceptance.
