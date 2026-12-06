# Follow-up brief for Antigravity — audit addendum fixes #18, #20 + sealed-in-gold check

## Context
You already implemented fixes #1–#17 in this repo (working tree, uncommitted, HEAD `1c910ff`).
This is a small follow-up pass for three items found after your first run. Read
`design/review/site-audit-20261206/findings-addendum.md` first (full evidence), plus `AGENTS.md`.

## Must not break
- Do NOT touch `docs/PROJECT-STATUS.md` this time (the coordinator repairs it by hand afterwards).
- Do NOT touch duplicate "Go to event details" controls, template overflow/clipping, `.pp-stage-actions`
  (Petal Post round's fix), the hero h1, or `templates/*/*.json` copy.
- Do NOT commit, do NOT push, do NOT add payment UI or dependencies.

## Fixes
1. **#18 — sub-16px form inputs (S2, iOS focus-zoom trap).** On the legacy-shell templates the RSVP /
   wishes / edit-panel form fields render at **14.4px**: measured at 390px on mysuru-royal, lotus-lights,
   temple-doors, sealed-in-gold, woodland-birthday, little-moon (Petal Post sweep says 8 templates total;
   same shared shell). Fields: `author`, `message`, `guests-N`, `title`, `date`, `venue`, `guestName`,
   `partySize`, `attending`, `guestCount`, `description`. Root cause: shared legacy-shell form CSS
   (`src/components/invitations/legacy.astro` / `src/styles/invitation.css`, font-size 0.9rem).
   Fix: set those form `input, select, textarea` to **16px** (`1rem`), keeping padding/borders/design
   otherwise unchanged. Do NOT disable pinch-zoom. Verify with the checker at
   `design/review/site-audit-20261206/input-fonts.mjs` (serve `dist/` on 4173 first): 0 fields below
   16px on every template page at 390px. Sweep ALL 14 template pages, not just the six sampled.
2. **#20 — generated sitemap (S2).** `public/sitemap.xml` (hand-written, 16 URLs) goes stale at 3 new
   templates/day. Replace it with a build-time generated sitemap: an Astro endpoint
   `src/pages/sitemap.xml.ts` that lists `/`, every `/invitations/<id>/` from `src/lib/templates.ts`,
   and `/research/competitors/`, using the `site` origin from `astro.config.mjs`
   (`https://4325-agrda7wchqfdodrxm2r744fow4.instabox.tech/`). Delete `public/sitemap.xml`.
   Keep `public/robots.txt` pointing at `/sitemap.xml`. Verify `dist/sitemap.xml` after build lists all
   16 URLs (and that removing/adding a template JSON changes it — do NOT actually add/remove a template;
   verify by reading the endpoint code + the built file).
3. **Sealed-in-gold cover controls (verify, fix if real).** The Petal Post sweep reports the sealed-in-gold
   cover pair at 43px (1px short of 44px). The audit probe in the cover state did NOT flag them (only 7
   small targets, all label-wrapped inputs), so the sweep may have measured in the opened state. Measure
   the cover open/skip controls in BOTH states (cover up + opened) at 390px with Playwright; if either
   measures <44px in either state, raise it to ≥44px (same pattern as fix #9 for temple-doors). Report the
   measured numbers for both states either way.

## Acceptance (assert by measurement)
- `npm run check` 0 errors; `npm run build` 16 pages.
- `input-fonts.mjs` at 390px: 0 sub-16px inputs on all 14 template pages.
- `dist/sitemap.xml` exists, lists 16 URLs, and `public/sitemap.xml` is gone (or, if Astro keeps a stale
  copy, say so explicitly).
- Sealed-in-gold cover controls ≥44px in both states (or a measured statement that they already were).
- Full `npx playwright test` green. Impeccable `detect --json --changed` — report the count and confirm
  0 NEW findings vs the pre-existing advisories.
- Leave everything uncommitted and report exactly what changed + the verification numbers.
