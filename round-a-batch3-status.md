# Round A Batch 3 — 2026-12-07

- Royal Nikah Emerald: reduced hero copy, kept the emerald arch interaction, moved the canonical date, venue, countdown and calendar link to a Save the Date section.
- Rajdwar: reduced hero copy, retained the palace gate interaction, and added Save the Date with the canonical date, venue, countdown and calendar link.
- Classic Ivory: retained the split newspaper masthead and book, reduced the hero, added Save the Date, and hid the reverse page until the existing peel state.
- Kalyanam: retained the kolam framing, reduced the hero, and added Save the Date with canonical date, venue, countdown and calendar link.
- Mallige Morning: reduced the jasmine hero and added Save the Date. Wired the existing couple illustration in a new Meet the couple section and the mandap illustration beside the details schedule, with lazy loading, dimensions, aspect ratios and 380w/506w srcsets. The venue image is expected to load on scrolling.
- All five existing RSVP forms now have native Open RSVP disclosures. The shared countdown implementation was not changed; it updates all matching tiles.

Checks: Node 24 `npm run check` passed with 0 errors and 0 warnings (85 hints); `npm run build` passed with 22 pages; `git diff --check` passed. Static built Save the Date text was compared with the JSON dates, times and weekdays. Mallige Morning's 506w images total 81,694 bytes and the 380w images total 53,806 bytes.

Not verified: Playwright, screenshots, actual hero measurements, particle overlap, motion, keyboard and reduced-motion behavior, live countdowns, RSVP submission and image rendering; the coordinator will run browser verification. The requested `.agents/skills/competitor-design/SKILL.md` was absent. The six newest templates' images remain outside this batch. No deployment, push or commit performed.
