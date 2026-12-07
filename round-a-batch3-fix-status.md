# Round A Batch 3 hero fixes — 2026-12-07

- **Royal Nikah Emerald:** Removed the arch's duplicate monogram and short names panel. The main heading is the only couple-name display in the hero. Moved the existing drag instruction immediately beneath the subtitle, and removed the eyebrow's default margin to group the copy. Dragging or using arrow keys still shifts the lattice and now increases the gold glow on the main names. The hero retains its full-height layout and 65vw name width.
- **Classic Ivory:** Reduced the hero copy gap from 12px to 4px, masthead internal gaps from 8px to 2px, removed nameplate vertical padding and reset the eyebrow and heading margins. All copy, the split masthead and the book opening remain.

Node 24 `npm run check`: 0 errors, 0 warnings, 85 hints. `npm run build`: 22 pages. `git diff --check`: clean.

Browser verification was not run as requested. The coordinator must measure both heroes at 390px and verify the arch interaction, motion, accessibility paths, countdowns and RSVP; the copy-height targets and absence of visual or interaction regressions are not yet confirmed. No commit, push or deployment was performed.

- **Rajdwar spacing:** Reduced the hero copy gap from 12px to 4px and reset the eyebrow margin to tighten the span from monogram to closing line. Node 24 `npm run check`: 0 errors, 0 warnings, 85 hints; `npm run build`: 22 pages; `git diff --check`: clean. Browser measurement remains with the coordinator, as requested.
