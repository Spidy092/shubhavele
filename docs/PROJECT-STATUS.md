# Project status

**2026-12-02 · Naadu motion-fix pass — all 8 motion gaps implemented and verified**

Updated only the Naadu template (`src/components/invitations/naadu.astro`, `src/styles/invitations/naadu.css`), its Playwright coverage (`tests/per-template-layouts.spec.ts`), and this log — preserving all fictional content (Anand Menon & Divya Pillai, #AnandWedsDivya, dates 21–23 Jan 2027, The Village Green, Vellavoor), section order, and existing interactions.

- **1. Scroll-driven scenes:** added rAF-throttled scroll progress (`--na-cp` and `--na-focus`) on `[data-na-scroll]` scenes across hero, orange road (`#street`), families board, event cards, countdown/chai, and closing scene, with static layout under `html:not(.js)` and `prefers-reduced-motion: reduce`.
- **2. Bus drive-in:** `.na-bus-figure` (`[data-na-bus]`) now scales and advances (`--na-bus-scale` 0.44 → 1.0, `--na-bus-y` −36px → 0) with scroll progress through `#bus`; `.na-bus-board` stays hidden under `html.js` until `.na-bus-arrived` (while `#na-bus-banner` and `.na-bus-board` remain statically readable without JS and immediately settled under reduced motion).
- **3. Moving train:** removed the static figure-bound `.na-train-strip` and added four independent full-width `.na-train-track` lanes (`[data-na-train]`, reusing `#na-train-symbol`) across hero, street, countdown, and closing that cross continuously via `@keyframes na-train-cross`, pause centered under reduced motion, and produce zero horizontal overflow.
- **4. Falling petals/leaves:** upgraded `[data-na-petals-canvas]` to DPR-scaled canvas, 30 mobile / 58 desktop larger higher-contrast petals and veined leaves, delta-time fall (`115–230 px/s`) + horizontal sway. Measured 2s viewport pixel diff: **4.09%** over the families board (was ~0.1%).
- **5. Swipe carousel:** rebuilt the three polaroids in `#story` into `.na-carousel` with a scroll-snap track (`[data-na-carousel-track]`), centred-slide enlargement (`.na-polaroid--centre` / `data-active="true"`), Prev/Next buttons, dot indicators, `n / 3` live count, and `ArrowLeft`/`ArrowRight` keyboard navigation (320px-safe, zero page overflow), while keeping the 3-photo lightbox working.
- **6. Bell-cord pull animation:** intercepting the opening tap on `[data-tap-reveal]` runs a 580ms `.na-cord-pulling` animation (`.na-cord` extends, `.na-bell` drops and swings) before letting the shared `wireTapReveals` engine toggle `aria-expanded`, label (`"Hide the date"`), and `#na-bus-banner` visibility (immediate under reduced motion).
- **7. Animated chai sip:** overlaid a pixel-aligned `<svg class="na-chai-overlay" viewBox="0 0 1012 1012">` over the 1:1 `naadu-chai.webp` glass so `[data-na-chai-liquid]` visibly drops step-by-step on each sip (`data-sip-level` `3 → 2 → 1 → 0 → 3` refill) alongside rising steam and status updates.
- **8. Visible ticket-punch animation:** wrapped `[data-open]` in `[data-na-ticket-stage]` with `[data-na-punch-hole]` (popping hole) and `[data-na-ticket-stub]` (`"23 JAN"` stub tearing and rotating away over ~1.15s via `.na-punching`) before settling into the compact dark-green `"View event details"` pill, preserving music autostart/pause and replay.
- **Verification:** `npm run check` 0 errors (0 warnings, 57 hints); `npm run build` 16 pages; full `npx playwright test` **73 passed, 10 visual skipped, 0 failed** (including 12 Naadu tests covering all 8 motion features, 320px carousel, no-JS readability, and reduced motion); Impeccable source scan on `naadu.astro` + `naadu.css` returned 0 errors and only 2 pre-existing warnings (`border-accent-on-rounded` on `.na-board`); screenshots captured in `design/review/naadu-motion/` at `1440/768/390/360` plus `320` carousel and motion states with zero console/page errors and `0` horizontal overflow at all widths.
- **Flaky-test fix (coordinator, after independent verification):** the bell-cord test failed 1 in 2 full-suite runs — its retrying assertions could first evaluate after the 580ms pull had finished under parallel load. The mid-pull checks are now one-shot reads immediately after the press. Full suite re-run twice consecutively: **73 passed, 10 visual skipped, 0 failed** both times. Independent verifier measured all 8 gaps passing on the built page (bus scale 0.44→1.0, train +100–132px/2s, petal pixel-diff 3.72%/2s, carousel swipe/buttons/keys, cord pull before banner, chai liquid 0→112px, punch hole + tearing stub).

**2026-12-02 · Polish round — alignment fixes for all 14 audit findings (Antigravity build; final verification by hand)**

Audit: `~/workspace/shubhavele-rebuild/alignment-audit.md` (1 high, 3 medium, 10 low). All 14 fixed and verified against the live build; after-screenshots + crops in `~/workspace/shubhavele-rebuild/alignment-after/` (29 full-page shots at 320/360/390/768/1440 + 21 element crops).

- **H1 research table** (`src/pages/research/competitors.astro`): table now fits its wrapper at 1440 (table 1230 px = wrapper 1230 px, Price column fully readable, no scroll needed); at 320/360/390 a visible "SCROLL →" cue + right-edge fade mark the scrollable region. The caption scrolls with the table.
- **M1 scratch-foil labels** (shared engine, `src/lib/invitation-client.ts` `paintFoil()`): the label/sublabel font now shrinks via `measureText` until it fits the canvas with ≥6 px padding. Pixel-verified on the painted canvas for **all 14 templates at 320 and 390** (label-ink bounding box): every label fits, worst padding 10 px/side (was +41 px clipped on little-moon at 320).
- **M2 homepage header at 320** (`src/pages/index.astro`, `src/styles/home.css`): "How it works" now ends 20 px inside the viewport edge (was sliced); no document overflow.
- **M3 peacock "The Day Unfolds" at 320**: all four rows now use one consistent time-left / title-right layout (long titles wrap under themselves); no more mixed stacked vs one-line rows.
- **L1 details-grid equal heights**: Schedule + Venue cards now stretch to equal height at 768/1440 on all 9 affected templates (probe: emerald 453/453, mysuru 248/248, lotus 250/250, mallige 249/249, little-moon 247/247, temple-doors/sealed/peacock 292/292, woodland 251/251).
- **L2 schedule descriptions**: time in a fixed left column, description left-aligned and wrapping under itself on all 9 listed templates (was right-aligned with wide gaps and dangling wraps).
- **L3 countdown orphan "go"** (lotus, mallige at 320): "to go" now stays together — "143 days and / 4 hours to go", "94 days and / 19 hours to go".
- **L4 emerald heading**: "Counting Down to / "I Do"" — the quoted phrase is wrapped in a non-breaking span and never splits.
- **L5 RSVP gap at 320** (marigold, silk, sealed, peacock): stacked rows are compact (first-row height ~161–163 px); the 60–80 px empty gap is gone.
- **L6 sealed-in-gold**: "The Day in Gold" now uses the same time-left / description rows as the details card — one schedule presentation on the page.
- **L7 lotus hero at 1440**: hero composition centred (was right-of-centre with an empty left half).
- **L8 homepage filters at 320**: single horizontally scrollable row, no wrap ("Baby shower" reachable by scrolling).
- **L9 petal-post mini-cards at 320**: card height now hugs content; the ~40% empty bottom is gone.
- **L10 silk story/steps at 1440**: the two columns end evenly.
- **Verification (this round):** `npm run check` 0 errors (0 warnings, 57 hints); `npm run build` 16 pages; full `npx playwright test` **68 passed, 10 visual skipped, 0 failed** (axe 0 WCAG A/AA violations in the suite's axe test); 33 after-screenshots captured with zero console/page errors. Impeccable: `impeccable context` run once this session (scoped-refinement path, no PRODUCT.md block); `impeccable detect --json --changed` → 0 errors, 15 warnings + 2 advisories, all pre-existing intentional design details (accent borders on rounded cards, side-tab accents, decorative grid textures that are part of each template's identity) — none tied to the 14 alignment fixes, so none changed, to avoid altering approved designs. Antigravity hit its quota mid-run (RESOURCE_EXHAUSTED, resets ~26 min) after applying the fixes; the final verification, screenshots, commit and deploy were done by hand. Committed locally (see git log); **not pushed** — see the GitHub-push note below.
- **Deployed 2026-12-02 ~07:13 IST to box-0dbbd6** (live at https://4325-agrda7wchqfdodrxm2r744fow4.instabox.tech/): backups `eight-weddings/dist-before-polish-20261202` and `touch-calendar/site-before-polish-20261202`; both `eight-weddings/dist` and the `site` target (`touch-calendar/site`) replaced with the new build; `serve-demo.py` restarted with the same arguments. Live check: homepage + all 14 invitation pages + research page all 200; `naadu.ics` + other wedding .ics 200 (the 3 non-wedding templates — little-moon, woodland-birthday, nam-mane — have no .ics by design, 404 as before); naadu marker (`AnandWedsDivya`), scratch marker (`SCRATCH THE STARLIGHT`) and the research `SCROLL` cue all present in live HTML. Gotcha for future deploys: the Astro build does **not** emit `rsvp-events.json` — it is a box-side file the server requires at startup, so it must be copied from the backup into each fresh dist (the first restart after this deploy failed on its absence; restored from backup, server up). The live site was briefly 502 (~2 min) during the restart. Commit `aefd8b2`.
- **Left for later:** the founder should compare the naadu screenshots with the InviteTale demo; the research page's international section is still marked not yet researched (founder said "not now" 2026-12-02).

**2026-12-02 · Naadu — 14th template, storybook Kerala village journey (per-template build)**

Founder brief (2026-12-02): build one template exactly like the InviteTale "Naadu" demo (invitetale.com/demo/naadu) — same design, layout, sections and interactions — with new fictional content and original artwork. The demo's names, families and story text were not copied; all art is original procedural SVG.

- **Fictional content:** Anand Menon & Divya Pillai, hashtag #AnandWedsDivya; parents Rajan & Suma Menon (groom), Mohan & Geetha Pillai (bride); venue The Village Green, Vellavoor, Kerala (fictional village). Story: Anand misses the last bus from the Vellavoor stand one monsoon evening; Divya, waiting out the rain at her father's tea shop, pours him a glass of chai and shares her umbrella. Dates mirror the demo (sample dates): Engagement Thu 21 Jan 2027, Mehendi Fri 22 Jan, Wedding Sat 23 Jan 2027 (Muhurtham 11:05 am, sadya follows), Reception Sat 23 Jan 7 pm — weekdays verified with `date` (21 Jan 2027 Thursday, 23 Jan Saturday).
- **Layout (`naadu`, `templates/wedding/naadu.json` + `src/components/invitations/naadu.astro` + `src/styles/invitations/naadu.css`):** storybook Kerala, mobile-first portrait, no top nav; pale sky blue, leaf/paddy greens, dark forest green boards/pills/headings, warm orange road/marigold/&, cream signboards, red bus, pink/peach sunset; very large dark-green serif names with an orange script &; gold serif on dark-green boards. Sections in demo order: (1) hero over coconut palm/farmers/cow/blue train with a gold perforated "PUNCH THE TICKET" button that punches away into a "View event details" pill and starts the music, dark-green "Scroll down" pill, floating music/share buttons bottom-left; (2) orange-road street scene (house with couple sign, tea shop, milkman, bicycle, motorcycle); (3) dark-green families board edged with a banana-leaf line, with the `?guest=` greeting and EN/KN toggle; (4) shared details block (Schedule, venue, day-of banner, calendar/directions) so the shared route tests hold; (5) red/yellow "WEDDING SPECIAL" bus driving in, destination board "23 JAN 2027", speech bubble "Pull for the date" beside a red bell cord with brass bell — the cord is the shared tap-to-reveal engine and reveals "SATURDAY 23 January 2027 — Save the date"; (6) OUR STORY (new tea-shop/bus-stand text) + three polaroids on a string with pegs (centre larger, tilted) opening a full-screen lightbox with caption, "n/3" counter, gold-outlined Previous/Next/Close and arrow-key support; (7) four yellow signboard event cards, each with its own scene art, date/time/venue/dress code and red-underlined Directions (Google Maps) + Save the date (.ics) links; (8) "HOUR BY HOUR" wedding-day programme; (9) countdown tiles (large red days number, ticking seconds) + chai scene with a "Sip the chai" button that visibly animates steam and reports the sip (the demo's did nothing visible); (10) ticket-stub scratch card (shared engine, gold foil) revealing the wedding date — the polish-round convention of one scratch card per template; (11) dark-green "BEFORE YOU COME" board with tiled-roof top (hashtag, stay, weather, parking, bus to reception) and contact links labelled as a demo placeholder (no real numbers or group linked, same display-only treatment as the gift QR); (12) pink/peach sunset closing with palm silhouettes and the blue train; (13) wishes wall ("A ticket for the couple", shared wishes behaviour, "Punch it" submit) + Share the invitation. **No RSVP form** (the demo has none) and **no gift QR** (the closing line says presence is the only gift) — deliberate, documented deviations; the shared route tests were extended, not weakened (naadu added to the routes list, homepage count 13 → 14).
- **Art:** 8 new original procedural SVG builders in `scripts/generate-premium-art.mjs` (naadu hero, naadu-street, naadu-bus, naadu-photo-1/2/3, naadu-chai, naadu-sunset), rendered to 506w + 380w WebP pairs in `public/art/` and recorded in `design/asset-library/asset-registry.json` (108 → 124 entries). A reusable inline-SVG blue-train symbol recurs across the hero, street, countdown and closing scenes; orange/yellow petals fall throughout via a fixed canvas.
- **Shared behaviour kept:** wishes wall, EN/KN toggle, live edit preview, guest greeting, day-of banner, countdown tiles + text, music autostart on punch, share with clipboard fallback, tap-to-reveal (bell cord) and scratch (ticket stub) via the shared engines. `src/lib/templates.ts` sequence gained `naadu` (last among weddings) so the homepage grid lists 14.
- **Accessibility:** ticket punch, bell cord, lightbox open/prev/next/close and chai sip are all real keyboard-reachable buttons; scroll-reveal hidden states only under `html.js`; all event details readable without scripting; every animation has a reduced-motion path (scratch finishes immediately, bus sits at final size, steam off, train strip static).
- **Fixes found during verification:** (1) the bell cord + bell were inside the tap-reveal button, but the shared engine rewrites the button's `textContent` on toggle and wiped them out — the cord/bell now live in an aria-hidden sibling that forwards clicks to the button; (2) the train-strip `<svg>` had no `viewBox`, so it rendered at the 150px default height and overlapped the art's train — `viewBox="0 0 300 64"` added at all three use sites, so the strip now rides the road at the figure's base.
- **Verification:** `npm run check` 0 errors (0 warnings, 57 hints), `npm run build` 16 pages (homepage + 14 invitations + research), full `npx playwright test` **68 passed, 10 visual skipped, 0 failed** (was 60 passed before this round; +7 new naadu tests + the naadu route test). Screenshots in `design/review/naadu/` — naadu at 1440/768/390/360 (opened state) plus bus-revealed and lightbox states at 1440/390, zero console/page errors during capture (script: `design/review/naadu/capture-naadu.mjs`). No independent visual critique obtained yet. Uncommitted, not pushed or deployed (same GitHub-push block as before).
- **Left for later:** the founder should compare the naadu screenshots with the InviteTale demo; the parallel alignment auditor's findings (if any) were not folded in here.
- **2026-12-02 · Meta description fix:** homepage `<meta name="description">` still said "thirteen" after Naadu made it 14 — changed to "fourteen" in `src/pages/index.astro`. Re-verified: `npm run check` 0 errors, `npm run build` 16 pages, full `npx playwright test` **68 passed, 10 visual skipped, 0 failed** (re-run after the one-word change; the first run was cut off by a VM restart with no result). Committed with this fix; pushed to GitHub with the polish round.

**2026-12-02 · Interactions polish — scratch-to-reveal + tap-to-reveal on all 13 templates (Antigravity build; verifier-finished by hand after a runtime restart)**

Founder feedback (2026-12-02 ~10:29 IST): "It's nice. Add some scratching, revealing, interaction little, check the alignment and see the competitors and for inspiration." Competitor patterns used (from `~/workspace/research_notes/wedding-invitation-competitors-20261201-1811/report.md` and `~/workspace/shubhavele-rebuild/international-research.md`): TyingKnot/ShareInvite-style scratch-reveal and tap-to-reveal openings, Toran flip cards, Greenvelope envelope openings. Little Moments was NOT used (founder said not to act on it yet). No alignment-auditor findings were forwarded to this round, so no separate alignment fixes were applied here; alignment was checked only via the existing viewport/axe tests (see below).

- **Shared engines (one copy each, `src/lib/invitation-client.ts`, documented in `docs/per-template-layouts.md`):** `wireScratchCards` — `[data-scratch-card]` with `data-scratch-label/sublabel/colors/ink/accent/threshold/revealed-text`, canvas `[data-scratch-canvas]`, progress `[data-scratch-progress]`, hint `[data-scratch-hint]`, Reveal button `[data-scratch-reveal]`; foil painted from per-template colours, ~28px erase brush, finishes at 42% cleared (`.done` class, hint text, Reveal button hidden, bubbling `shubhavele:scratch-revealed` event for bursts). `wireTapReveals` — `[data-tap-reveal]` buttons toggling `[data-reveal-target]` with `aria-expanded` + label swap. Emerald-arch's bespoke scratch code was deleted and migrated to the shared engine (same section, button text "Reveal the dates without scratching", same hint behaviour).
- **Per template (one scratch card each, in that template's own palette; one tap-to-reveal each except emerald-arch, which already has lightbox + tilt + burst):**
  - `emerald-arch`: emerald foil scratch revealing Haldi & Mehendi + Wedding dates (shared engine now); existing lightbox/tilt/burst kept.
  - `mysuru-royal`: gold foil scratch revealing the date & Lalitha Mahal Palace; tap-to-reveal ceremony notes per programme entry.
  - `lotus-lights`: silver-aqua foil scratch revealing the venue; tap-to-reveal celebration notes.
  - `mallige-morning`: jasmine-white foil scratch revealing a hidden blessing; tap-to-reveal morning notes.
  - `marigold-courtyard`: marigold foil scratch revealing the wedding date (reveal triggers its existing petal burst); tap-to-reveal garland notes.
  - `petal-post`: blush petal foil scratch revealing the venue (Empress Botanical Garden, Pune); flap-lift tap-to-reveal postscript.
  - `silk-and-kolam`: wine-silk gold foil scratch revealing the date; tap-to-reveal kolam step notes.
  - `temple-doors`: sandstone/brass scratch revealing the muhurtham time (no burst, keeping its calm tone); tap-to-reveal milestone notes.
  - `sealed-in-gold`: crimson wax scratch revealing a hidden message; break-the-wax-seal tap-to-reveal venue.
  - `peacock-hall-3d`: peacock-teal foil scratch revealing the date; tap-to-reveal feather notes (3D spin kept).
  - `woodland-birthday`: leaf-green foil scratch revealing the birthday wish; tap-to-reveal picnic notes.
  - `nam-mane`: brass scratch revealing the housewarming date; tap-to-reveal house notes.
  - `little-moon`: starlight foil scratch revealing the celebration date; tap-to-reveal moon notes.
  Scratch content is only data already in each template's JSON (date/venue/short fictional blessing) — no new event facts invented. No `upi://`, UPI ID, phone or handle added anywhere (grep-verified).
- **Accessibility:** every scratch has a keyboard/tap Reveal button; every reveal is a real button with `aria-expanded`/`aria-controls`; reduced motion finishes scratch immediately with no foil and no transitions; no-JS hides canvas/Reveal button/tap buttons via `html:not(.js)` CSS so all content stays visible and readable.
- **Tests:** `tests/per-template-layouts.spec.ts` gained 4 tests — shared engines across 4 templates (scratch Reveal button + tap-reveal toggle, keyboard Enter), no-JS readability, reduced-motion behaviour, and pointer-drag scratching to threshold on marigold-courtyard. The existing emerald-arch scratch test still passes against the shared engine.
- **Fixes found during verification (by the finisher, after the Antigravity run was interrupted):** (1) the new shared-engines test loops 4 full page loads with no timeout — it took 23s alone and timed out at the 30s default under full-suite load; added `test.setTimeout(120000)` to it and to the no-JS and reduced-motion multi-page tests. (2) the pre-existing viewport test (`tests/invitations.spec.ts:48`, 8 viewports × 15 routes with full image decode) timed out at its 180s budget under full-suite load — its error-context snapshot showed it on the last route (little-moon) with no assertion failure, i.e. pure slowness; standalone it takes ~2.5 min, so the budget was raised to 300s (same remedy as the earlier 90s → 180s raise). No assertions were weakened.
- **Verification (finisher re-ran after the fixes):** `npm run check` 0 errors (0 warnings, 57 hints), `npm run build` 15 pages, full `npx playwright test` **60 passed, 10 visual skipped, 0 failed** (was 56 passed before this round; +4 new tests). Screenshots in `design/review/interactions-polish/` — 40 files: every template at 1440 (foil + tap-reveal states), emerald-arch/mysuru-royal/petal-post/little-moon at 768/390/360 with the scratch revealed, zero console/page errors during capture (verified visually on the mysuru tap-reveal, petal-post revealed scratch and emerald-arch 360 shots — no overflow at 360).
- **Process note:** the Antigravity run was cut off by a VM/runtime restart while the full suite was nearly done (past test 62); the finisher verified the tree as found (all 13 templates + shared client + tests already edited, screenshots already captured except the 360s), fixed the two timeout failures above, re-ran the full suite green, captured the missing 360px shots, and updated these docs. A stray `.tmp-shots3.mjs` at the repo root belongs to the parallel alignment auditor, not this round — left untouched. Uncommitted, not pushed or deployed (same GitHub-push block as before).

**2026-12-02 · Per-template layouts, Phase 2 (three parallel builders + verifier)**

Phase 1 rebuilt emerald-arch and temple-doors; Phase 2 rebuilt the other 11
templates the same way, so all 13 now have their own layout component, CSS,
palette, section order and art — no template renders through the legacy shell
any more. Uncommitted, not pushed or deployed (same GitHub-push block as the
premium rebuild: no git credentials on this VM).

- **New layouts:** `mysuru-royal` (dark plum/gold palace, countdown-first),
  `lotus-lights` (aqua-teal lotus, story-first), `mallige-morning` (cream/green
  jasmine, wishes after RSVP), `marigold-courtyard` (cream/marigold, toran +
  garland-strand cover), `petal-post` (blush letter, story-first),
  `silk-and-kolam` (wine/gold, two-column hero, swatches), `sealed-in-gold`
  (crimson/gold, letters-first), `peacock-hall-3d` (dark teal, spinning 3D
  card), `woodland-birthday` (storybook fox/picnic, book opening, no wedding
  RSVP), `nam-mane` (clay/brass housewarming, two-column hero, attendance
  form instead of wedding RSVP), `little-moon` (dark navy moon garden,
  cloud-lift cover, baby shower). Per-template tests in
  `tests/<id>.spec.ts` assert each layout's palette (computed colours) and
  heading order.
- **Contract note:** `docs/per-template-layouts.md` now documents that the
  shared client gates the `?guest=` greeting, EN/KN toggle, wishes wall,
  per-function RSVP wiring, live edit-preview `input` handler, opening-music
  autostart and reduced-motion cleanup behind the root `data-wedding`
  attribute — so the non-wedding layouts (`woodland-birthday`, `nam-mane`,
  `little-moon`) carry `data-wedding` too, while `data-wedding-scene` stays
  omitted (no three.js motion chunk on any per-template page).
- **Art + registry:** 50 new original procedural SVG → WebP files (506w +
  380w pairs) across builders B/C/D — lotus/mallige/mysuru/woodland details +
  story, marigold/nam-mane/petal/kolam details + story, little-moon
  stars/tea/story, peacock feather/hall/story, sealed-gold
  letter/courtyard/story — recorded in
  `design/asset-library/asset-registry.json` (108 entries total; Phase 1's 12
  verified present, no duplicates). Provenance notes in
  `~/workspace/shubhavele-rebuild/provenance-{b,c,d}-*.md`.
- **Verification (Phase 2):** `npm run check` 0 errors (0 warnings, 57
  hints), `npm run build` 15 pages, `npx playwright test` 56 passed, 10
  visual skipped (visual baselines are opt-in), 0 failed. Screenshots at
  1440/768/390/360 for homepage + emerald-arch, mysuru-royal, petal-post,
  little-moon, plus every template at 1440, in
  `design/review/per-template-layouts/` (contact sheet
  `contact-sheet-1440.png`), zero console/page errors during capture.
  Distinctness comparison at
  `~/workspace/shubhavele-rebuild/distinctness-comparison.md`: every template
  is visibly distinct; closest pair is lotus-lights vs mallige-morning (same
  centered hero composition, separated by palette, art, button shape and
  section order).
- **Fixes found during verification (11 failures → 0):** (1) four templates
  had renamed the shared `#details-title` heading ("Festival Schedule",
  "Postcard Itinerary", "Morning Programme", "The Day") — restored to
  "You're invited." (EN/KN) to match the other 9 templates and the shared
  route tests; (2) five per-template specs asserted countdown days as exactly
  2 digits (`/^\d{2}$/`) but 2027 dates are 3-digit day counts (109, 164) —
  relaxed to `/^\d{2,}$/`; (3) nam-mane's edit form used different labels
  ("Host names or event title", "Address or neighbourhood (optional)") and a
  different summary ("Try your own housewarming details") from the other 12
  templates — aligned to the shared wording; (4) the axe scan was run while
  scroll-reveal cards and the cover were mid-fade, so axe blended partial
  opacities into contrast failures — the test now scrolls the page to settle
  every reveal before scanning (colours at full opacity pass); the settled
  axe scan reports 0 violations on home + all 13 open demo states;
  (5) nam-mane's edit test assumed audio starts paused, but opening a
  `data-wedding` root autostarts cover music — the test now pauses first if
  playing, and matches the music buttons by exact name (nam-mane also has a
  floating music FAB); (6) load timeouts raised: viewport test 90s → 180s,
  branding test 30s → 120s, axe test → 180s, editable test → 60s (branding
  alone takes 21.5s; the full suite runs ~4 min).
- **Impeccable source scan:** 15 findings, all reviewed and deliberately
  kept, none fixed — 13 warnings are intentional accent borders on cards
  (wish-card leading/top edges, a kolam double-rule banner, two header bars
  whose radius is top-only so the bottom border cannot clash) and 2
  advisories are intentional motifs, not generic grid overlays (the
  marigold toran band of repeating flower dots; the temple-doors brass-stud
  dot field, already kept in Phase 1). Changing any of them would flatten
  deliberate per-template design, so they are recorded here rather than
  "fixed".
- **Accessibility spot-check:** keyboard control (route tests drive every
  template by keyboard Enter), skip link, and reduced-motion paths all pass
  in Playwright (reduced-motion + touch-replay tests pass; the axe scan with
  settled reveals reports 0 WCAG A/AA violations on home and all 13 open
  demo states).
- **Left for later:** no independent visual critique was obtained yet
  (Impeccable detector only) — the founder should compare the new
  screenshots with the artifact and the competitor board; the closest-pair
  note above (lotus-lights vs mallige-morning hero composition) is the one
  place a further layout divergence would add the most; the draggable
  wishes-wall notes from the artifact are still not rebuilt (static grid).

**2026-12-02 · Per-template layouts, Phase 1 (architect + Antigravity builds)**

Founder feedback (2026-12-02) was that all templates looked the same — one shared shell, same sections in the same order, only data varying — and authorized copying structure/layouts/ideas from competitor research into original designs. Phase 1 breaks the single shell and rebuilds the two flagship templates with it. Uncommitted, not pushed or deployed (same GitHub-push block as the premium rebuild: no git credentials on this VM).

- **Layout system:** `src/pages/invitations/[id].astro` is now only a dispatcher: it globs `src/components/invitations/*.astro` by file name and renders the component matching a template's new optional `layout` field, falling back to the shared legacy shell (`src/components/invitations/legacy.astro`, the old shell moved verbatim) when `layout` is unset or its component is missing. `src/lib/templates.ts` gained the optional `layout`, `milestones` (story timeline) and `families` (parents' lines) fields. The only client change is a data-attribute extension point in `src/lib/invitation-client.ts`: `[data-cd-days/hours/mins/secs]` countdown tiles, kept in sync with the same remaining time (1s tick while a seconds tile is present). Per-template layouts omit `data-wedding-scene`, so the client skips the three.js motion chunk and the opening is driven purely by `[data-open]` + the `.opened` class. Full contract (file conventions, schema, every supported data attribute, CSS/art conventions, how to add a template without touching shared files) in `docs/per-template-layouts.md`. Adding a template now needs only its JSON, its component, its CSS and its art.
- **Emerald Arch rebuild** (`emerald-arch`, layout `emerald-arch`): faithful to the Emerald Arch web artifact — deep emerald/gold/marigold; splitting-panel cover with lanterns and peacock-feather mark; arch-framed hero; ticker marquee; arch-shaped countdown tiles; scratch-to-reveal dates (with a keyboard "Reveal the dates without scratching" button); story timeline rail from `milestones`; two-day celebrations grid with tilt; venue; gallery + lightbox; wishes wall; per-function RSVP; display-only gift QR; blessing; live edit preview. Section order: invited → countdown → scratch → story → celebrations → venue → gallery → wishes → RSVP.
- **Temple Doors rebuild** (`temple-doors`, layout `temple-doors`): deliberately distinct at a glance — warm sandstone/terracotta/gold, no green; doors-parting cover with brass-stud panels and sun crest; carved rectangular frames; story-first order (story → venue → celebrations → details → slim terracotta countdown band → gallery → RSVP → wishes); vertical "order of the day" schedule list instead of cards; calm lamp-glow motion, no ticker/scratch/tilt/petal rain.
- **Art:** six new original procedural SVG builders in `scripts/generate-premium-art.mjs` (emerald-details, emerald-pavilion, emerald-story, temple-details, temple-pavilion, temple-story), rendered to 506w + 380w WebP pairs in `public/art/` and recorded in `design/asset-library/asset-registry.json`. Both templates no longer reuse the shared `details.webp` / `pavilion.webp` / `story-wedding.webp`.
- **Tests:** new `tests/per-template-layouts.spec.ts` (6 tests: artifact section order, scratch reveal, lightbox, temple story-first order, visual distinctness via computed palette, no-JS readability). Four existing tests in `tests/invitations.spec.ts` were updated to the new user flow — the cover is a full-screen veil, so the axe/RSVP/language/flip tests now open the invitation first (keyboard Enter on the hero open button, which works under the cover) instead of mouse-clicking controls behind it. The 112-navigation viewport test got a 90s timeout (it ran 29.3s alone; the two richer layouts pushed it over the 30s default under full-suite load).
- **Fixes found during verification:** (1) the layouts initially hid `<main>` with `aria-hidden` while the cover was up, which removed the h1 from the accessibility tree — removed the `aria-hidden` toggling (the cover is a `role="dialog"` veil, not a modal); (2) the lightbox `<img>` had no `src`, which made `image.decode()` throw in the viewport test — it now defaults to the hero art; (3) the fixed music button overlapped the "Back to cover" link at 390px — the stage-action rows now carry 68px right padding under 760px.
- **Verification (Phase 1):** `npm run check` 0 errors (0 warnings, 57 hints), `npm run build` 15 pages, `npx playwright test` 37 passed, 10 visual skipped (visual baselines are opt-in). Screenshots at 1440/768/390/360 for homepage + both templates (opened state) plus both covers, in `design/review/per-template-layouts/`, with zero console/page errors during capture; the two templates are visibly distinct at every width and there is no horizontal overflow. Impeccable source scan: 1 advisory only — the temple-doors cover's brass-stud dot field flagged as a "decorative grid-line background"; reviewed and kept, it is the intentional carved-door stud motif, not a generic grid overlay. Homepage House Lights identity untouched.
- **Left for later phases (superseded by Phase 2, 2026-12-02 — all 11 now have
  their own layouts; see the Phase 2 entry above):** the other 11 templates
  still render through the legacy shell (their `layout` is unset) — each needs
  its own component + CSS + art following `docs/per-template-layouts.md`; the
  draggable wishes-wall notes from the artifact were not rebuilt (the wall is
  a styled static grid; the shared client appends notes as list items); the
  wishlist of per-template ideas in the contract doc (e.g. 3-moods selector
  per template, guest-journey framing) is unbuilt; no independent visual
  critique was obtained yet (Impeccable detector only) — the founder should
  compare the new screenshots with the artifact before Phase 2 extends the
  system.


Three-step premium rebuild completed locally (uncommitted, not pushed or deployed):

- **Templates, art & asset registry (Step 1):** Added four new wedding templates bringing the catalogue to 13 total: `emerald-arch` (`peacock-arch` opening), `temple-doors` (`temple-doors` opening), `sealed-in-gold` (`wax-seal` opening), and `peacock-hall-3d` (`card-3d` opening). Generated original procedural WebP art pairs (`506w` and `-small.webp` `380w`) in `public/art/` via `scripts/generate-premium-art.mjs` and recorded provenance/rights in `design/asset-library/asset-registry.json`. Verification (Step 1): `npm run check` 0 errors, `npm run build` 14 pages.
- **Homepage mood selector & invitation guest features (Step 2):** Expanded the homepage collection grid in `src/pages/index.astro` to all 13 templates and added the interactive "One wedding, three moods" selector (`Emerald Arch`, `Mysuru Royal`, `Mallige Morning`) for Aarav Nair & Diya Shetty. Added client-side, non-transmitting guest features on wedding invitations in `src/pages/invitations/[id].astro` and `src/lib/invitation-client.ts`: per-function demo RSVP with meal preference, safe `?guest=` personalised greeting + wishes wall, English / ಕನ್ನಡ (`EN`/`KN`) language toggle, save-the-date / day-of banner, decorative display-only UPI gift QR placeholder (no payment payload), and a flippable card back ("See the back"). Verification (Step 2): `npm run check` 0 errors, `npm run build` 14 pages, Playwright 29 passed, 10 visual skipped.
- **Competitor research page (Step 3):** Added `/research/competitors/` (`src/pages/research/competitors.astro`) using only verified findings from the 1 Dec 2026 research report across 15 Indian wedding invitation sites (Top 7 detailed profiles, sites 8–15 summaries, pricing landscape, accessible 15-site feature matrix, 7-point playbook, what-not-to-copy list, all open questions/caveats, 15 sources with crawl dates, and international competitors explicitly marked not yet researched). Linked from the homepage footer in `src/pages/index.astro` only, with Playwright coverage in `tests/research.spec.ts`. Verification (Step 3): `npm run check` 0 errors (26 files, 0 warnings, 57 hints), `npm run build` 15 pages built, `npx playwright test` 31 passed, 10 visual skipped (visual baselines are opt-in).

**Independent verification (coordinator, 2026-12-02):** Re-ran `npm run check` (0 errors, 0 warnings, 57 hints), `npm run build` (15 pages), `npx playwright test` (31 passed, 10 visual skipped) on the final tree. Captured screenshots at 1440/768/390/360 for homepage, Emerald Arch, Temple Doors and the research page (`design/review/premium-rebuild-verify/`) with zero console/page errors, and compared them with the approved comps. Two intentional deviations recorded: (1) invitation pages keep the shared light theme with per-template palettes rather than the comp's full dark-emerald Emerald Arch page — the emerald/gold/marigold identity is carried by the arch artwork and controls, and all comp features are present; (2) mobile template pages put the stage copy before the opening art (existing page structure) rather than art-first. Impeccable detector: 0 findings on app source; 36 warnings/advisories on built HTML, all non-blocking (approved pearl palette, pre-existing eyebrow pattern, full-bleed hero). One real finding fixed: the flippable card back used an `<h3>` that skipped a heading level (h1 → h3) — changed to a styled `<p class="scene-back-title">` with matching CSS; re-verified (check 0 errors, build 15 pages, flip + axe tests pass, detector skipped-heading count 0).

**Ship (coordinator, 2026-12-02):** Committed locally as `72b6553` ("Premium rebuild: 13 templates, guest features, competitor research") on `main`, on top of `063030d`. **Push to GitHub did NOT happen — blocked on authentication:** no git credentials exist on this VM (`git push` fails with "could not read Username for 'https://github.com'"; `gh` is not logged in), and the GitHub connector's snapshot-push cannot carry the binary `.webp` artwork (UTF-8 only), so a partial push would leave the repo broken. Remedy: sign in to GitHub on this VM (`gh auth login`, device flow) and then `git push origin main`, or give the connector binary-file support. **Deployed to instabox box-0dbbd6:** box resumed; found the live server actually serves `eight-weddings/dist` (8-invitation build) on port 4325 at https://4325-agrda7wchqfdodrxm2r744fow4.instabox.tech, not the `site` symlink (6-invitation build). Backed up both to `*-before-premium-20261202` dirs, replaced both with the new 15-page build (112 files, incl. regenerated `rsvp-events.json` for all 13 templates — the box server requires it at startup), restarted serve-demo.py with the same arguments. Verified live: homepage + all 4 new templates + research page + .ics return 200 with the new content, confirmed both from inside the box and through the public URL.

**2026-12-01 · Repo rebuilt to match the hosted build (nine invitations)**

The GitHub repo held only the first commit (four invitation demos) while the instabox box served a newer nine-invitation build. The repo source was rebuilt from that hosted build so a fresh `npm run build` reproduces it: five new wedding templates (Lotus Lights, Mallige Morning, Marigold Courtyard, Petal Post, Silk & Kolam) with their artwork, wedding gesture openings (lamps, jasmine, garlands, envelope, kolam), the blessing section, Add to calendar `.ics` endpoints, the live edit preview, cover music autostart, and the wedding-default collection filter. The three.js effect chunks were recovered byte-for-byte from the hosted build into `public/_astro/`; the invitation client was rewritten in TypeScript to drive them. Verification: `npm run check` 0 errors, `npm run build` 10 pages, all 10 HTML pages and all 3 CSS bundles byte-identical to the hosted build (after normalising hashed asset names), 93 files in both builds, and Playwright 19 passed / 10 visual skipped (visual baselines are opt-in). The `.ics` files differ only in DTSTAMP (build time). The only remaining file-level difference is the client bundle hash, since the rebuilt client is a fresh TypeScript port of the hosted bundle. Changes are uncommitted for review; nothing was pushed to GitHub and nothing in the instabox box was modified.

**2026-11-30 · House Lights homepage and approved identity integrated locally**

The founder selected House Lights from the three [concepts](../design/review/DIRECTIONS.md). The approved homepage scope comprises the hero and four working invitation previews. The help and FAQ content and invitation behavior remain in place. Two original responsive courtyard images, a concise film title and an abrupt cut to a light catalogue deliver the design. [Independent review](../design/review/HOUSE-LIGHTS-INDEPENDENT.md) documents the revised house entrance and narrow-frame checks. The last branding step replaced the historical marks with the user’s approved artwork.

- [Prior visual audit](../design/review/CURRENT-AUDIT.md) and [live competitor reference library](../research/design-references/reference-index.md).
- [Anti-slop tools comparison](../research/skills/anti-slop-comparison.md) and [Astryx evaluation](../research/skills/astryx-evaluation.md).
- [Brand QA results and actual screenshots](../design/review/branding/QA.md).
- [House Lights rules and approved identity](../DESIGN.md).

The role of the local acceptance evidence is to verify the implementation and current interactions. Public field metrics and comparative quality scores remain unmeasured. The functional and static checks are local. Shipping beyond the pilot page, payment/auth integration and public deployment remain outside the requested scope.
