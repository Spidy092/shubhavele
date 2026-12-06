# Brief for Antigravity — Shubhavele site-audit fixes (2026-12-06)

## Brief score (before building)
- LENGTH: 92/100 — one page of fixes, findings file carries the detail.
- SPECIFICITY: 96/100 — every fix names page, viewport, measured value, root-cause file:line, exact fix.
- STAKES: 98/100 — must-not-break list first (below); no push; no redesign; no clobbering other rounds' work.
- FRONTLOAD: 95/100 — task + must-not-break in the first lines.
- ADDRESS: 95/100 — written for an Antigravity CLI agent working in this repo.
- **Overall ~95 — build.**

## Task (one line)
Fix audit findings #1–#17 in `design/review/site-audit-20261206/findings.md` (read that file first — it is the
spec; each row has page, viewport, severity, measured evidence, root-cause file:line, exact fix), then verify
by measurement. Do NOT redesign anything; keep every template's own palette, layout and section order.

## Context (read first)
- Repo: the directory you are given with `--add-dir` (`~/workspace/shubhavele-repo`), branch `main`, HEAD `ff3c1e8`.
- Read `AGENTS.md` and `DESIGN.md` and apply `.agents/skills/shubhavele-design/SKILL.md`,
  `.agents/skills/mobile-native/SKILL.md` and `.agents/skills/humanizer/SKILL.md` (meta copy must sound human,
  not generated). Re-measure with the probe at `design/review/site-audit-20261206/probe.mjs`
  (see `.agents/skills/empirical-responsive-audit/SKILL.md` — render first, measure, name the exact element).
- Fictional fixtures only. No new dependencies without asking. No fabricated rankings, counts or claims.
- The site sells customised digital wedding invitations. Founder's public contact (already approved for the
  site): email `invitation@bhaivatech.com`, phone `+91 88613 31340`. Live origin:
  `https://4325-agrda7wchqfdodrxm2r744fow4.instabox.tech/`.

## MUST NOT BREAK — read before touching any file
1. **Do NOT revert the uncommitted hero-headline change.** `src/pages/index.astro` currently has h1
   `Every celebration<br />starts with an invitation.` (uncommitted, a hero coordinator's work). Preserve it
   exactly. Before editing any file run `git status` and `git diff --stat`; if a file shows changes you did
   not make, edit surgically around them — never rewrite a whole file, never `git checkout` anything.
2. **A Petal Post coordinator is working in this repo right now.** You MUST NOT fix these two classes:
   (a) template responsive overflow / clipping, (b) duplicate controls ("View event details" button +
   "Go to event details" link on all 14 template pages — findings P1/P2). Leave them exactly as they are.
3. **Do NOT push to GitHub. Do NOT commit.** Leave your changes uncommitted for the coordinator to verify
   and commit. Do not touch `templates/*/*.json` wording except where a fix explicitly says so.
4. **Do NOT add "Buy this template" buttons or any payment/checkout UI.** Payment Links do not exist yet.
5. **Do NOT touch the noindex question beyond fix #1 as specified** — it IS fix #1 (remove it from template
   pages); that is the specified change, do it.

## Fixes (from findings.md — implement all 17, in this order)
1. **noindex:** remove `<meta name="robots" content="noindex, nofollow">` from all 14 template pages.
   Root: `src/layouts/Base.astro:17` (`demo` prop) — stop emitting it for demo/template pages (or drop the
   `demo` noindex entirely if no page still needs it; homepage + research never had it).
2. **Sitemap + robots:** add `public/robots.txt` (allow all, `Sitemap:` line) and `public/sitemap.xml`
   listing `/`, all 14 `/invitations/<id>/`, `/research/competitors/` — no new dependency; a static file is
   fine (template list is in `templates/*/*.json`). Set `site` in `astro.config.mjs` to the live origin above.
3. **Canonical:** emit `<link rel="canonical" href="<site><pathname>">` from `Base.astro` on every page.
4. **JSON-LD:** in `Base.astro` — homepage: `Organization` (name Shubhavele, email
   `invitation@bhaivatech.com`, telephone `+91 88613 31340`) + `WebSite`; every page: `WebPage`; template
   pages add `BreadcrumbList` (Home → Collection → template name). Invent NO offers, prices or ratings.
5. **Meta descriptions:** rewrite all 14 template metas + homepage meta to unique 120–155 chars, composed
   from template `name` + occasion + the JSON `description` field (trim to a complete sentence; end with a
   Shubhavele-template phrase). Root: `src/components/invitations/legacy.astro:61` passes
   `description={template.subtitle}` — change the passed value, NOT the visible on-page subtitle text.
   `og:description` follows. Naadu's current "Are getting married, back home — …" fragment MUST be replaced
   with a complete sentence naming Anand & Divya. Do not edit the JSON `description` wording itself.
6. **og:image:** add `og:image` + `twitter:card=summary_large_image` (+ twitter title/description) in
   `Base.astro`; homepage uses the hero courtyard image, each template page its own `template.art.src`
   (absolute URL) with `og:image:alt` from `template.art.alt`.
7. **Footer contact:** add `invitation@bhaivatech.com` (`mailto:`) and `+91 88613 31340` (`tel:+918861331340`)
   to EVERY footer: homepage (`src/pages/index.astro:213`), shared legacy footer
   (`src/components/invitations/legacy.astro:292`), naadu footer (`src/components/invitations/naadu.astro:652`)
   and each per-template component's footer, styled to each page's own palette. Verify in built HTML on all
   16 pages.
8. **Naadu tap targets:** "Directions" (77×24), "Save the date" (102×24), "All invitations" (95×23),
   "Browse more invitations" (173×24), "Scroll down" pill (125×41) → `min-height: 44px`, vertically centred.
   File: `src/components/invitations/naadu.astro`.
9. **Temple Doors cover:** "Open the Invitation" (139×42) + "Skip opening" (97×42) → `min-height: 44px`.
10. **Homepage carousel @≤480px:** edge cards clip titles mid-word ("suru Royal" at 320). Narrow the ring /
    reduce visible side cards so NO partial card title renders. Desktop ring behaviour unchanged.
    Files: `src/pages/index.astro`, `src/lib/showcase-carousel.ts`.
11. **Homepage heading:** retitle "Most Popular Invitation Templates" (fabricated ranking, no evidence) to
    a non-ranking title, e.g. "Fourteen templates, one turning ring". Keep the name-list sub-copy.
12. **Petal Post @320:** "VIEW EVENT DETAILS" wraps to two lines — reduce letter-spacing/padding at ≤360px
    so it fits on one line. (Alignment only; do NOT touch overflow/clipping or the duplicate link below it.)
13. **Emerald Arch arrows:** `ea-gallery-arrow` 31×44 → 44×44 hit area (padding; keep glyph size).
14. **Homepage filter "All" button:** 19×44 → ≥24px wide via horizontal padding.
15. **Alt text:** woodland-birthday hero art (`/art/birthday.webp`, `alt=""`) and little-moon cloud cover
    (`/art/little-moon-cloud-cover.webp`, `alt=""` ×2) → use `template.art.alt` on the PRIMARY cover `<img>`;
    keep decorative lightbox duplicates `alt=""`.
16. **Homepage filter row @390:** "Baby shower" chip half-cut with no visible scroll cue — make the
    end-fade/scroll affordance actually visible at the row's right edge.
17. **Naadu carousel captions:** hide/fade the caption on non-centred cards so no half-word caption renders;
    centred card keeps its full caption.

## Scope — what NOT to touch
- No template redesign, no palette/layout/section-order changes, no new pages, no payment UI, no changes to
  `templates/*/*.json` copy, no changes to the duplicate "Go to event details" links, no changes to any
  overflow/clipping behaviour on template pages, no changes to the hero h1 text.
- Do not edit `design/review/petal-post-baseline/`, `design/review/petal-post-sweep/`, `design/review/sweep/`,
  `tests/probe-petal-post-baseline.mjs`, `tests/run-sweep.mjs` (another round's files).

## Acceptance criteria (assert by measurement, never by code presence)
- `npm run check` → 0 errors. `npm run build` → 16 pages (14 templates + homepage + research; count
  `templates/*/*.json` first — if the daily cron has added templates, the count is 2 + template count).
- `npx playwright test` → green (full suite; the 112-navigation test is slow — give it its 90s timeout).
- Impeccable: `.agents/skills/impeccable/scripts/impeccable detect --json --changed` → 0 new findings
  (baseline before your changes was `[]`).
- Re-run the audit probe: `BASE=http://127.0.0.1:4173 node design/review/site-audit-20261206/probe.mjs`
  (serve `dist/` first) → 0 horizontal overflow at 320/360/390/768/1440; every fixed tap target re-measured
  ≥44px tall (≥24px wide) at the viewport where it was found; every page still exactly 1 h1; zero console /
  page errors.
- Screenshots 1440/768/390/360 of homepage + naadu + petal-post + emerald-arch + temple-doors into
  `design/review/site-audit-20261206/shots/` (name them `fix-<slug>-<width>.png`).
- `grep` the built HTML: contact email + phone on all 16 pages; canonical on all 16 pages; JSON-LD on all
  16 pages; `noindex` on 0 template pages; `robots.txt` + `sitemap.xml` in `dist/`; every meta description
  120–155 chars and unique.
- If any acceptance item fails, fix it and re-run — do not report a partial pass as done. If you stall, hit
  quota, or cannot run a check, say so explicitly and stop; do NOT silently finish by hand.
- Update `docs/PROJECT-STATUS.md` with a short entry (what changed, verification results). Leave everything
  uncommitted.
