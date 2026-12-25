# Palace Light · local browser verification

2026-12-09. Verified the actual local Astro build of `/invitations/mysuru-royal/` in Chromium. The redesigned cover takes up the full viewport and uses the compact brand symbol on phones. The album adds native touch scrolling and explicit next/previous and keyboard controls. Event details came from the original Mysuru Royal fixture.

- Final cover: [320px](cover-320.jpg), [360px](cover-360.jpg), [390px](cover-390.jpg), [768px](cover-768.jpg), [1440px](cover-1440.jpg). Compared the 390px and 1440px renders with the approved preview. The added programme and RSVP shortcuts replace the single prototype link; smaller subtitles retain the visual hierarchy without competing with the names.
- [Guest journey at 390px](mobile-guest-journey.jpg): cover, scratch, Kannada welcome and countdown, programme and venue, gallery, RSVP. [Structured browser results](verification.json) include editor, calendar and keyboard gallery checks.
- `npm run check`: no diagnostics. `npm run build`: all 11 invitation routes and associated calendar files built. The existing bundle-size warning for a lazy animation chunk remains.
- `npm test`: 30 tests passed, 10 opt-in visual baseline tests skipped. Touch emulation covered opening the doors and removing foil. Keyboard and reduced-motion alternatives worked. Static event details were available with JavaScript disabled. The all-route automated accessibility check used settled reduced-motion states; motion flows were tested separately.
- [Impeccable CSS source](impeccable-source-css.json): no findings. [390px rendered](impeccable-render-390.json) and [1440px rendered](impeccable-render-1440.json): residual warnings note the letter-spaced subtitle and cream palette. The subtitle at 12px is an intentional quiet invitation label; the cream is retained for the readable printed-programme treatment. These warnings are not accessibility pass/fail scores.

No independent visual review score was claimed. No new checks on physical devices, outside Chromium, or on a deployed redesign. No production RSVP, deployment, push or commit was performed.
