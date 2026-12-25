# Wave 4 K · Public footer and legal presentation regression (25 Dec 2026)

Scope and authority: UX-01 / REQ-062, existing public presentation only, main `eb31d6998eeb2652622494329ec813f5034c5e8b`, #111 reservation comment 8063534923. No production source, renderer bytes, legal copy, business/contact facts, gate decisions, branding, template assets, providers, payment/auth or deployment changed. The actual legal-page gate is still locked absent protected owner approval. The fictional existing rehearsal fixture is explicitly noindex, not published terms or owner/legal approval. No external requests or mail/telephone activation.

## Exact scoped evidence

Node v24.24.0, lockfile-pinned installed Astro/Playwright dependencies from Wave 3; previous exact-source mirror rechecked against current main, 50 local source/tool/fixture files plus package/lock, 22 copied actual public assets including original approved logo. Other art/public assets and other routes were omitted, not replaced with fake images. Isolated config uses exact existing resolvePublicBuild/loadApprovedPublicLegal and same legal route injection pattern/entrypoint, but omits other config integrations and routes, so **not** whole-project verification. Explicit apex-primary target; no Cloudflare mode. Actual compiled locked homepage: 1 page, 8.11s; rehearsal generates homepage and three exact static endpoint files /privacy/index.html, /terms/index.html, /contact/index.html, 2.15s (Astro reports 1 page; three injected endpoints separately listed). Both exit 0. Main controller already verified full build separately; this does not duplicate that run.

`tests/public-legal-presentation.browser.mjs` (blob `250351a645326e8521f16633637f0afdcb3e0ea8`) read-only prebuilt artifact test. Real native Chromium, five widths 320/360/390/768/1440, locked and separate explicitly fictional rehearsal. JS disabled, reduced motion, 100% and 200% root font enlargement (not true physical device or browser zoom/AT). Actual keyboard Tab and activation, visible focus box/outline, horizontal page overflow, actual logo decode/aspect, footer email/telephone presence/omission, four exact named header link destinations including apex account; support/sales/grievance links inspect href only. Exact legal page bytes, noindex, local status, Terms→Privacy→Contact→home roundtrip and checked gate absence in locked artifact. Browser routes intercepted and served only from local build directories at the designated apex origin; other requests aborted and asserted absent. Unavailable assets allowed 404 (partial asset mirror); no art acceptance claim.

Developer run **1/1 pass**, 166.891s test, 168.556s process, 0 fail/cancel/skip. Initial harness asserted URL synchronously following Enter and observed previous page URL; corrected by awaiting browser navigation; no app source changes. No demonstrated source defect. Existing 25 route×width branding and icon manifest checks not runnable against partial route/assets; no claim. No translation review, actual legal content correctness, physical AT, actual template artwork or whole public-site acceptance.

## Reproduce on authorized checkout (local only)

Install pinned dependencies with `npm ci` and use pinned Chromium (or supported executable). Use clean local environment with all CF_PAGES* and SHUBHAVELE_PUBLIC_LEGAL_MODE/BUNDLE unset. Do not use real owner data or provider context. Set ASTRO_TELEMETRY_DISABLED=1. Build outputs in a temporary directory outside the repository; avoid deployment, use existing checked-in synthetic fixture only.

```sh
export ASTRO_TELEMETRY_DISABLED=1
export SHUBHAVELE_PAGES_SITE_TARGET=apex-primary
fixture_dir=$(mktemp -d)
export SHUBHAVELE_PUBLIC_LEGAL_LOCKED_DIST="$fixture_dir/locked"
export SHUBHAVELE_PUBLIC_LEGAL_REHEARSAL_DIST="$fixture_dir/rehearsal"
npm run build -- --outDir "$SHUBHAVELE_PUBLIC_LEGAL_LOCKED_DIST"
node --input-type=module -e 'import {rehearsal} from "./tests/fixtures/approved-public-legal.synthetic.mjs";import {spawnSync} from "node:child_process";const r=spawnSync("npm",["run","build","--","--outDir",process.env.SHUBHAVELE_PUBLIC_LEGAL_REHEARSAL_DIST],{env:{...process.env,...rehearsal},stdio:"inherit"});process.exit(r.status??1)'
SHUBHAVELE_PUBLIC_PRESENTATION_SCREENSHOTS="$fixture_dir/screens" node --test tests/public-legal-presentation.browser.mjs
```

The developer used actual separate local directory artifacts `locked-dist` and `rehearsal-dist` with `PLAYWRIGHT_CHROMIUM_EXECUTABLE` and screenshot directory supplied. The commands above provide the full-source equivalent for a future authorized checkout; full-source browser run not claimed here. 25 actual rendered screenshots captured in disposable local evidence directory; representative 320px and 1440px 200% captures independently inspected by developer, original footer logo/backing intact, visible white focus rectangle for Collection; contact email wraps at 320px and the focused grievance link has visible default browser outline. Screenshot captures reproducible via optional environment variable, not checked into production/static assets. Selected SHA-256:
- locked-footer-320-200.png `c2cfbb616b277ab63467ab7ceeef1cd5b72c22a6ea2ba064c15ecc27033927e1`
- rehearsal-contact-320-200.png `37e29f913c57273a931e1766223ac1660b8ab9e6e6f9c8eb9d410a93c6839c07`
- rehearsal-footer-1440-200.png `09e0eed662fc24bc59646ca51397b1cf0b11f4914ed9add78c894e65cb7797c3`
- rehearsal-contact-1440-200.png `a6b93d84882470102c273ff263a5d2048ee22880606013eeae9a0f374785c6c3`

Rollback: remove these two new test/evidence files only. Separate independent reviewer pending; no self-certified acceptance.
