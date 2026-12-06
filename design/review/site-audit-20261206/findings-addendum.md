# Audit findings — addendum (2026-12-06 ~04:20 IST)

Found after the main findings file, while Antigravity was running the 17-fix brief.
These are IN SCOPE for this round (responsive position / tap targets) — not Petal Post classes.

## #18 (S2) — Sub-16px form inputs on the legacy-shell templates (iOS focus-zoom trap)

| Field | Value |
|---|---|
| Pages | mysuru-royal, lotus-lights, temple-doors, sealed-in-gold, woodland-birthday, little-moon (6 of 11 sampled; Petal Post sweep reports 8 templates total — same shared shell) |
| Viewport | All phone widths (measured at 390) |
| Defect | Every RSVP / wishes-wall / edit-panel form field renders at **14.4px** — below the 16px iOS threshold, so focusing any field on iOS auto-zooms the page and it cannot scroll back. Fields: `author` (text), `message` (textarea), `guests-N` (select), `title`, `date` (datetime-local), `venue`, `guestName`, `partySize`, `attending`, `guestCount`, `description` |
| Measured evidence | `input-fonts.mjs` run against the baseline build at 390px: e.g. mysuru-royal 8 fields at 14.4px; temple-doors 9 fields at 14.4px; woodland-birthday 8 fields at 14.4px. Homepage, emerald-arch, naadu, petal-post, nam-mane: all inputs ≥16px (clean). |
| Root cause | Shared legacy shell form CSS — `src/components/invitations/legacy.astro` form fields and/or `src/styles/invitation.css` (form font-size 0.9rem = 14.4px). One shared root cause, not per-template. |
| Exact fix | Set form `input, select, textarea` font-size to **16px** (`1rem`) in the legacy shell styles, keeping the visual design (padding/borders) otherwise unchanged. Re-measure with `input-fonts.mjs` at 390 — 0 fields below 16px on every template page. Do NOT "fix" it by disabling pinch-zoom. |

## To verify during post-fix verification (not yet confirmed as defects)

## #19 (S1) — Live server sends `X-Robots-Tag: noindex, nofollow` on EVERY response (SEO research, 04:39 IST)

| Field | Value |
|---|---|
| Source | SEO skills research (agent 26404e7f), verified by its own curl 2026-12-06 04:39 IST against the live site: every response carries `X-Robots-Tag: noindex, nofollow` + `Cache-Control: no-store`. |
| Why it matters | Fix #1 (removing `<meta name="robots">` from template pages) is USELESS while the server sends `X-Robots-Tag: noindex` — Google cannot index anything, and no sitemap/meta/JSON-LD work matters until the server headers change. This dwarfs the on-page SEO fixes. |
| Root cause | The demo server on box-0dbbd6 — `eight-weddings/scripts/serve-demo.py` (NOT in the repo; lives on the box) — sets those headers on every response. |
| Exact fix (deploy step) | At deploy time, inspect `serve-demo.py` on the box via `instabox exec`, remove the `X-Robots-Tag: noindex, nofollow` header (and review `Cache-Control: no-store` — static assets should be cacheable; keep `no-store` only if a specific route needs it), restart the server by exact PID, then `curl -I` the live homepage + a template page and confirm NEITHER header is present. Report the before/after headers in the final report. If the script cannot be changed safely, say so and leave the on-page fixes in place — do not claim the site is indexable. |

## #20 (S2) — Hand-written `public/sitemap.xml` will go stale at 3 templates/day

| Field | Value |
|---|---|
| Source | SEO research 04:39 IST: the audit round's sitemap is hand-written with 16 URLs and "will go stale at 3 templates/day unless generated from templates.ts". |
| Exact fix | Replace the static `public/sitemap.xml` with a build-time generated sitemap from the template catalogue — an Astro endpoint (`src/pages/sitemap.xml.ts`) that lists `/`, every `/invitations/<id>/` from `templates.ts`, and `/research/competitors/`, using the `site` origin from `astro.config.mjs`. Keep `public/robots.txt` pointing at it. Verify the built `dist/sitemap.xml` lists all pages after a build that adds a template. |

## To verify during post-fix verification (not yet confirmed as defects)

- **Sealed-in-gold cover controls at 43px** (Petal Post sweep reports the cover pair 1px short of 44px).
  My probe in the cover state did NOT flag them (sealed-in-gold showed only 7 small targets, all label-wrapped
  inputs) — the sweep may have measured in the opened state. Verify by measuring the cover controls in both
  states after the fix round; if 43px is confirmed, raise to 44px (same class as fix #9, in scope).
- **Tap-target overlap with the Petal Post round:** their fix list contains the same four tap-target items
  as my fixes #8 (naadu links), #9 (temple-doors 42px), #13 (emerald-arch arrows) plus sealed-in-gold 43px.
  This round fixes them first; the Petal Post coordinator resumes only after this round commits, so it should
  find them already fixed (verify-only). State the overlap plainly in the final report.
- **Petal Post button −32px left of centre** (their finding, cause `.pp-stage-actions padding-right: 64px`
  at ≤760px) is THEIR fix, not this round's — do not touch it here.
