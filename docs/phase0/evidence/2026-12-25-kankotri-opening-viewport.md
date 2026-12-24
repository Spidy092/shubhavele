# Kankotri sample — manual opening and skip fit a small phone

Scope: actual existing Gujarati invitation sample route `/invitations/kankotri/`, UX-01. CSS only: preserve original layout materials, postcard, envelope, flaps, motion, theme and existing content, no new art, paid/frozen versions, user-data or release changes.

## Reproduction

Current exact sample component b8bf99aa0fc9ab6d4dd278e05944b9cbabfa1d84, stylesheet afba21b3a0a409136b8199b8e58a20eeb9be9595. Real scoped local Astro sample built from original component and demo data, exact Chromium 158.0.8127.0. At 320×568 with reduced motion, existing mobile layout places the postcard before the interactive envelope. Open button y=413.7–564.7; Skip opening y=572.7–616.7 (ratio 0, entirely outside the first viewport). RED 0/1. Guest could miss the optional bypass and scroll before finding it. Browser scroll width was correct at 320; no invented horizontal-overflow issue.

## Correction

At the template's existing max-width 760px breakpoint, show the letter/envelope first and the secondary postcard next, matching existing DOM reading order and desktop left-to-right hierarchy. No shrinking/cropping art or removing it, no change to desktop. Preserve original animation and gesture JS unmodified, no auto-open, content still available without scripting.

After 320×568: Open y=180.3–331.2; Skip y=339.2–383.2; both completely inside the first viewport. Existing postcard follows. Other exact first-frame observations: 360×640 Skip bottom 401.8; 390×844 363.4; 768×900 431.6; 1440×900 530.5. All controls remain ≥44px high.

## Verification

Scoped actual Astro build passed. New actual sample Playwright suite **8/8 (17.2s)**, no skip for Chromium: 320/360/390/768/1440 viewport widths and normal/reduced motion; both primary controls fully visible on load, no auto-opening, manual keyboard opening focuses actual heading and native programme link, Skip moves focus and viewport to programme, no-JS direct programme continues to work, genuine small mobile touch taps opening/skip and existing pointer fold gesture retained. No raw artwork image verification: original Kankotri raster files were not locally materialized after cloud executor reset; no fetched/replaced art, no audio playback (audio/outside blocked). This is actual source layout and interaction evidence, not final image/UX certification.

Run local standard preview: `npx playwright test tests/kankotri-opening-access.spec.ts`. Independent review before merge; live release is separate. No paid V1/V4 or creative review renderer pins changed.
