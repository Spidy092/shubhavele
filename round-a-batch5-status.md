# Round A batch 5 status — 2026-12-07

- **Woodland Birthday:** compact book hero; date, venue, countdown and calendar in the second section. Added the birthday-girl portrait and woodland party scene.
- **Nam Mane:** compact doorway hero; moved the countdown into the second section with date, venue and calendar. Added the family portrait and housewarming scene.
- **Little Moon:** compact cloud hero; date, venue, countdown and calendar in the second section. Added the parents-to-be portrait and moon-garden scene.

Each image uses its JSON asset, 380w/506w srcset, lazy loading, explicit dimensions and a fixed aspect ratio. Existing local demo attendance forms are behind native RSVP disclosures. The shared countdown implementation was left unchanged and uses `querySelectorAll` for tiles. Canonical dates are Sunday 7 March, Sunday 21 March and Sunday 4 April 2027 respectively (India time).

Node 24: `npm run check` passed with 0 errors (95 hints); `npm run build` passed with 22 pages. `git diff --check` passed. Playwright, screenshots, rendered text bounds, image appearance, particle coverage, opening motion, RSVP interaction and independent visual review were not verified in this sandbox; the coordinator will verify them. No deployment, push or commit was made.
