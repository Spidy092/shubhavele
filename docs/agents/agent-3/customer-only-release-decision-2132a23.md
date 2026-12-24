# Agent 3 Independent Release Decision — `2132a23edfe1679db447f08cf2607b1db1950346`

**Date:** 2026-12-24 · **Candidate:** `agent4/production-integration` @ `2132a23edfe1679db447f08cf2607b1db1950346`
**Scope:** Customer-only production cutover on `https://shubhavele.life` (application Worker, Resend redirect fix, customer email registration/verification/login/reset/logout, dashboard, invitation routes, migration safety). **Studio, Super Admin, Cashfree payments, and real biometric processing stay OFF.**

## Decision

**`GO FOR CUSTOMER-ONLY PRODUCTION CUTOVER`**

No unresolved customer security, authentication, privacy, or data-integrity blockers were found in `2132a23edfe1679db447f08cf2607b1db1950346`.

## Independent Pre-Deployment Verification Evidence (Node `v24.24.0`, `chromium-1255`, `webkit-2388`)

| Check | Result | Evidence |
|---|---|---|
| `scripts/ph0/run.sh` | **PASS** | 10 identity tests + full Phase 0 quick lane |
| `npm run check` (`astro check`) | **PASS** | 569 files, 0 errors, 0 warnings, 126 hints |
| `npm run build` | **PASS** | 42 pages built in 2.59s |
| `npm run test:customer` (unit + workerd) | **PASS** | **114 / 114** (17.1s, 0 skipped) |
| `auth-email-retry` + `auth-workerd.integration` + `auth_email_redirect.test.mjs` (`42bc685`) | **PASS** | **21 / 21** (`301/302/307/308` fail closed as `dead` with `redirect: 'manual'`, clearing payload, never forwarding Resend token) |
| `commerce-admin` + `hosting-offer` + `customer-primary-origin` + `studio-auth-boundary` | **PASS** | **12 / 12** (15.1s, 0 skipped) |
| `mobile-entry-stability.spec.ts` + `guest-naadu.spec.ts` (Chromium/Firefox/WebKit) | **8 / 9 PASS** | Chromium + Firefox + mobile stability passed; WebKit `2388` local blob preview (`A3-DEF-014`, P2) remains open — **non-blocking** for auth cutover |
| Production dev-bypass code audit | **PASS** | `localQR`, `commerce.enabled`, `auth-email` capture, and sandbox checkout strictly require `APP_ENV==='development' && AUTH_LOCAL_DEV==='true'` + loopback |

## Pre-Cutover Operational Notes for Agent 4

1. Confirm `AUTH_PRODUCTION_APPROVED` is flipped to `"true"` only in the cutover deployment (`ops/cloudflare/apex-primary-locked/wrangler.app.json` currently has `"false"`), with `AUTH_LOCAL_DEV`, `TEST_COMMERCE`, `AUTH_EMAIL_MODE`, `CASHFREE_MODE`, and `PAYMENT_PRICE_PAISA` unset.
2. **Recommended cron trigger:** `ops/cloudflare/apex-primary-locked/wrangler.app.json` currently sets `"triggers": { "crons": [] }`. Transient Resend errors (`429`/`5xx`/unreachable) queue in `auth_email_outbox` and rely on `scheduled()` → `drainAuthEmail()`. Add a `*/5 * * * *` cron trigger so queued verification/reset emails retry automatically.
3. Keep `ops/cloudflare/studio-production/wrangler.json` (Studio) and `/admin/` (Super Admin) **unrouted/off** until Agent 3 completes the application completion branch and Agent 4 independently reviews it.

## Non-Blocking / Separate Scope Items (Kept Open)

- **`A3-DEF-019` (P2, Studio-only):** Reproduced failing on `2132a23` (`studio-source/service/tests/operations.browser.cjs:609`, `AssertionError: 320`). Must NOT block customer-only cutover while Studio stays off; Agent 3 will fix on `agent3/application-completion`.
- **`A3-DEF-020` (P3, Studio-only):** `proposed/0011_proof_allowance.sql` skips quota check if no allowance row exists. Studio-only.
- **`A3-DEF-014` (P2, WebKit preview):** `[webkit] tests/guest-naadu.spec.ts:49` local blob preview count `0` (passes on Chromium & Firefox). Agent 3 will fix on `agent3/application-completion`.

## Post-Deployment Verification Required (Live, After Cutover)

1. `GET https://shubhavele.life/api/auth/capabilities` returns `{"google":false,"password":true}` (or approved providers).
2. Real signup → Resend verification email delivery → email verification → password login → session restore → logout → password reset on `https://shubhavele.life/app/`.
3. Verify `/admin/`, `/desk/`, `/research/competitors/`, and unknown routes remain `404` during customer-only phase.
4. Verify rollback readiness (`wrangler rollback`) and D1 integrity post-migration.
