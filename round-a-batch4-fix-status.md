# Round A Batch 4 fix status — 2026-12-07

- **Emerald Arch:** moved the existing names and subtitle directly after the eyebrow and before the arch figure. The 65vw name rule and opening remain. At widths up to 600px, the ticker now wraps its five distinct items within the available width, without the rotated moving strip; repeated marquee items are hidden there. The desktop ticker remains animated.
- **Peacock Hall 3D:** moved the existing names and subtitle directly after the eyebrow and before the interactive card figure. The 65vw name rule and card interaction code remain.
- **Chandni Mahal 3D:** constrained the card's inside heading to its face, restored the card names to 1.05rem, and set the date to 0.7rem with wrapping and break opportunities. The date remains “Friday, 26 March 2027, 7:00 PM IST”; the card, names, interaction and palette remain. Actual character visibility requires a browser check.

No canonical data, countdown, RSVP, image wiring, or opening interaction code was changed. The other four Batch 4 templates were not edited in this fix.

Node 24: `npm run check` passed with 0 errors, 0 warnings and 92 hints; `npm run build` passed with 22 pages; `git diff --check` passed. Source was read back for order and sizing. Browser verification was not run as requested: the coordinator must measure copy height and name width, inspect the full Chandni date and Emerald ticker at 390px, and verify openings, motion, countdowns, RSVP, images and visual layout. No screenshots or independent design review were performed.

Card-names follow-up: reduced the Chandni inside-card names to 0.85rem and allowed wrapping within the card face; the date rule is unchanged. Node 24 `npm run check` passed with 0 errors (92 hints), `npm run build` produced 22 pages, and `git diff --check` passed. Browser verification was left to the coordinator as requested.
