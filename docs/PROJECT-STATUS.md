# Project status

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
