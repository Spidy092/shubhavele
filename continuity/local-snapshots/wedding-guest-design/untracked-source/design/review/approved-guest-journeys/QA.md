# Approved guest journeys · 2026-12-09

## Scope and observed references

- [Chandan Baag](https://invitara.co.in/demo/chandan-baag/): its setting carries from the opening into later scroll chapters. Mysuru adopts that continuity with its own palace imagery, Kannada greeting, numbered route and gallery. Direct interaction and content checked 2026-12-09.
- [Kamal Baori](https://invitara.co.in/demo/kamal-baori/): a tap on the lotus unlocks a portrait envelope into a full-screen scene; its later sections tie information to the same visual setting. Lotus Lights follows the opening sequence with original responsive imagery, then presents programme, venue and RSVP as separate chapters. Direct interaction and content checked 2026-12-09.
- [Dil Se Invite](https://dilseinvite.in/demo/arjun-meera/): Events and RSVP shortcuts are visible in the demo markup checked 2026-12-09. Both local redesigns expose guest information without requiring motion.

## Before and after

At 390px and 1440px the original programme used a generic details layout. Its content is now organized as an open numbered procession for Mysuru (a central route on mobile) and an evening timetable for Lotus (time and event on one line on mobile, across on desktop). Secondary sound/sharing controls follow the schedule. Effective design is not a passing score; browser frames were inspected and word wrapping, cover skip visibility and nav legibility were corrected.

- Mysuru: full-bleed palace opener, centered arch welcome, existing Kannada text and countdown, timetable, round optional seal, full-width swipeable/keyboard gallery, calendar, directions, RSVP and blessing.
- Lotus: pink/jade stationery, lotus-seal unfold, responsive lamp/basin still, optional water ripples, separate unobstructed programme and venue, calendar, RSVP and blessing. Opening is quiet. Music remains a separate opt-in.
- All existing names, dates, venues and events are unchanged. Event/map/calendar links do not depend on the reveal. No added stories, photos represented as the couple, ceremony claims or travel assumptions. No background video: the artwork and gestures already tell the story without an additional page load. Review video is only a demo recording.

## Verification

Astro check and build passed. Playwright Chromium: 31 passed, 10 opt-in visual baselines skipped. The default suite exercised keyboard, emulated touch, no-script and reduced-motion paths, opening/replay, event calendars, gallery, sound, and sample RSVP. The added direct RSVP test checks actual per-event calendar content and attendance controls on both routes. Shared fake RSVP transport, not a live service, is exercised by the regression suite.

Visual checks at 320, 360, 390, 768 and 1440 pixels: see [browser results](after.json), equal-viewport screenshots, and the opening-to-reply capture. Impeccable source and rendered outputs are kept as diagnostic evidence. Cream/sandstone in Mysuru, linen texture and decorative chapter labels are intentional; the overlay stages are not simultaneous guest-visible headings. No physical-device or independent design score claimed. No commit, push or deployment.

Mallige Morning is a standalone proposal for approval, not merged into the live invitation route. The eight remaining redesigns have proposed directions only.
