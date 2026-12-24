# Wave 6 — Live Production Postflight & Application Completion Handoff

**Date:** 2026-12-24 (UTC)
**Production Customer-Only Candidate (deployed by Agent 4):** `2132a23edfe1679db447f08cf2607b1db1950346` (Worker version `b5e00d0a-0477-4be8-bd29-d4d3d712fdce`; rollback `35187457-52cd-4ea2-ad97-29a4ed75a4b8`)
**Application Completion Branch (Agent 3, awaiting Agent 4 independent review):** `agent3/application-completion` (base `2132a23`)
- `9c08e2d` — Production Super Admin + `OPERATOR_ACCESS` MFA service (disabled by default)
- `4c0b756` — Studio 320px fieldset overflow (`A3-DEF-019`) + folder `<label>` nesting (`A3-ENV-002`)
- `11ef966` — WebKit `blob:` route filter (`A3-DEF-014`) + `/app/` 320px 200% zoom `.studio-wordmark` overflow

> **Independence note:** Because Agents 1 and 2 are unavailable, Agent 3 authored the code on `agent3/application-completion`. All test results on those three commits are **developer verification**, NOT independent QA. Agent 4 must independently review all release-critical changes before merging or deploying.

## 1. Live Production Postflight (`https://shubhavele.life`, non-destructive)

| Check | Result | Evidence |
|---|---|---|
| `GET /` | **PASS** | `HTTP 200` (`61,710B`) |
| `GET /app/` | **PASS** | `HTTP 200` (`25,896B`) |
| `GET /api/auth/capabilities` | **PASS** | `HTTP 200` `{"google":false,"password":true}` |
| `GET /api/auth/get-session` | **PASS** | `HTTP 200` `null` |
| `GET https://live.shubhavele.life/api/auth/capabilities` | **PASS** | `HTTP 200` `{"google":false,"password":false}` (host fence active) |
| `GET https://live.shubhavele.life/api/auth/get-session` | **PASS** | `HTTP 404` `{"error":"not_available_on_this_host"}` (host fence active) |
| `GET /api/templates` | **PASS** | `29` templates; `checkoutEnabled:false`, `paymentCheckEnabled:false`, `sharedPreviewsEnabled:false`, `sandboxPrice:null` |
| `GET /api/invitations`, `/api/admin/commerce`, `/api/account/orders` | **PASS** | `HTTP 401` `{"error":"sign_in_required"}` |
| `GET /admin/`, `/desk/`, `/desk/sign-in/`, `/activate/`, `/activate/team/`, `/review/`, `/nonexistent-qa-404/` | **PASS** | All `HTTP 404` (`361B`) |
| `GET /research/competitors/` (and without trailing slash) | **PASS** | `HTTP 404` (`361B`, `cache-control: no-store`) on apex, `integration-customer-studio.shubhavele.pages.dev`, and `4ce8fec5.shubhavele.pages.dev` |
| `GET /robots.txt` & `/sitemap.xml` | **PASS** | `200`; canonical `https://shubhavele.life/sitemap.xml`, zero `research`/`staging`/`instabox` references |
| `GET /favicon.ico` | **NOTE (P3)** | `HTTP 404` (`361B`) — produces 1 console 404 message on cold browser load |
| Browser `/app/` (`chromium-1255` at 320 / 390 / 1440px) | **PASS** | `Sign in` visible, Google button hidden, password submit visible, boot spinner hidden, no `/desk/` or `/admin/` links, `overflow: 0` at all 3 viewports, CLS `0.0359` / `0.0512` / `0.0394` (all `< 0.10`) |
| Live inbox completion (signup → email → verify → login → reset) | **UNVERIFIED (manual)** | Agent 4 observed Resend accepted verification on first attempt (`sent`); owner inbox click-through still required. |

## 2. Production Super Admin & `OPERATOR_ACCESS` Handoff (`9c08e2d`)

- **Zero Trust / Cloudflare Access is OPTIONAL.** `OPERATOR_ACCESS` enforces session-token SHA-256 digest binding + mandatory MFA enrollment/verification (`mfa_enrolled_at IS NOT NULL`, `mfa_verified = 1`) + immutable SQL-triggered `operator_audit_log` + CSRF origin check **without requiring Zero Trust billing onboarding**. `ACCESS_ISSUER`/`ACCESS_AUD`/`REQUIRE_CLOUDFLARE_ACCESS` can be added later as defense-in-depth.
- **Disabled by default:** When `SUPER_ADMIN_ENABLED` is unset (or any dev flag like `AUTH_LOCAL_DEV`, `TEST_COMMERCE`, `AUTH_EMAIL_MODE` is present), `handleSuperAdmin` returns `null` immediately with zero impact on customer routes.
- **Bindings required on `shubhavele-live-operator-access` (see `workers/operator-access/wrangler.template.toml` and `README.md`):**
  1. Dedicated D1 `shubhavele-live-operator-access` (`migrations/0001_operator_access.sql`) — never share with app or Studio D1.
  2. `workers_dev = false`, `preview_urls = false` (private service-binding-only).
- **Bindings required on `shubhavele-live-application`:**
  1. Service binding `OPERATOR_ACCESS` → `shubhavele-live-operator-access`
  2. Var `SUPER_ADMIN_ENABLED = "true"` (and route `/admin/*`, `/api/super-admin/*`, plus `/activate/team/*`, `/api/team/*` when `STUDIO` is attached)
  3. Optional service binding `STUDIO` → `shubhavele-live-studio` (requires active `user.id` in Studio's `photo_team_operators` table as well; both Workers fail closed independently).
- **Developer test results on `9c08e2d` + `4c0b756` + `11ef966` (Node `v24.24.0`):**
  - `tests/super-admin.workerd.test.mjs`: `4/4 PASS` (disabled-by-default, dev-bypass guard, unverified/customer/missing-MFA/expired/wrong-session/wrong-host denials, LIKE escape, CSRF origin, Studio delegation header strip, immutable audit triggers, operator revocation, `REQUIRE_CLOUDFLARE_ACCESS=true` fail-closed)
  - `scripts/ph0/run.sh`: `96/96 + 10/10 PASS`
  - `npm run check`: `572 files, 0 errors, 0 warnings, 126 hints`
  - `npm run build`: `42 pages built in 2.79s`
  - `npm run test:customer`: `114/114 PASS`
  - `studio-source/service npm test`: `96/96 PASS`
  - `studio-source/service/tests/operations.browser.cjs`: `1/1 PASS` (fixed `A3-DEF-019` 320px overflow)
  - `studio-source/review/worker-browser.cjs`: `5/5 PASS` (fixed `A3-ENV-002` folder label nesting)
  - `CROSS_BROWSER=1 tests/guest-naadu.spec.ts`: `3/3 PASS` (Chromium, Firefox, WebKit — fixed `A3-DEF-014` with tightened `blob:http://127.0.0.1:` origin guard)
  - `/app/` 200% font-size zoom @ 320px: `overflow: 0` (fixed `.studio-wordmark` 12px overflow)

## 3. Additional Production Config Reminders for Agent 4
- **`ops/cloudflare/apex-primary-locked/wrangler.app.json`:** `"triggers": { "crons": [] }` — add e.g. `*/5 * * * *` so transient Resend failures drain automatically via `scheduled()` → `drainAuthEmail()`.
- **Studio Worker (`ops/cloudflare/studio-production/wrangler.json`):** set `STUDIO_PROOF_ALLOWANCE = "enabled"` in production so `studio-source/service/review.mjs:81-94` enforces fail-closed `507` when no `photo_proof_allowances` row exists (`A3-DEF-020` clarification).
- **Favicon:** consider adding a static `/favicon.ico` (or `<link rel="icon">`) on public pages to eliminate the single cold-load `404` console error.
