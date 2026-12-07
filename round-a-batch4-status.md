# Round A Batch 4 status — 2026-12-07

The seven templates have full-height centred heroes, a separate Save the date section with a date disclosure, countdown tiles and calendar link, and constrained name widths. Existing openings and palettes are retained. The shared countdown tile updater was not changed. All seven have an RSVP form; six now use a native disclosure and Emerald Arch retains its existing RSVP control.

- **Peacock Hall 3D:** reduced hero copy, kept the card interaction and hid reverse content on first paint. Wired couple and mandap art.
- **Chandni Mahal 3D:** moved date, venue and countdown below the hero and retained the interactive palace card. No new images, as specified.
- **Lotus Lights:** reduced hero copy around the lamp scene and wired couple and mandap art.
- **Marigold Courtyard:** retained the toran, moved family and guest controls below the hero, and wired couple and mandap art.
- **Emerald Arch:** reduced hero copy, moved its ticker below the hero, adjusted the cover kicker wrapping at narrow widths, and wired couple and mandap art.
- **Temple Doors:** reduced hero copy around the doors and wired couple and mandap art.
- **Sealed in Gold:** reduced hero copy around the seal and wired couple and mandap art.

Each added image uses the JSON asset, lazy loading, explicit dimensions, a locked aspect ratio and 380w/506w srcset. Both file sizes exist for each of the six pairs. Dates in the new sections are formatted from each canonical JSON date in Asia/Kolkata; the canonical weekdays and venues were checked from the JSON. Chandni's image pair remains a follow-up. Some 506w pairs exceed the brief's 120KB combined desktop budget; original image quality was retained.

Node 24: `npm run check` passed with 0 errors; `npm run build` passed with 22 pages; `git diff --check` passed. Browser and Playwright checks were not run as instructed. Rendered copy dimensions, first-paint backfaces, opening and RSVP interactions, visual image quality and crops, particle coverage, countdown ticking, 390px strip behavior, no-script/reduced-motion behavior, and screenshot comparison remain for coordinator verification. No independent design review was performed.
