# Shubhavele — Agent 3 Wave 4 Owner-Facing Audit & Hosted Report

**Date:** 2026-12-24 · **QA Branch:** `agent3/quality-integration` · **Verified Integration Commit:** `0077e83eb4755e32501297bab9a292a3c6fe0c0a`

## Root Cause of "Login Not Visible / Not Working"

1. **Cloudflare Pages deployments** (`https://integration-customer-studio.shubhavele.pages.dev/` and `https://4ce8fec5.shubhavele.pages.dev/`) are **static-only**:
   - Homepage (`/`) **does** display `Sign in (/app/)` and `Try Naadu editor`.
   - Clicking `Sign in` (`/app/`) calls `/api/auth/capabilities`, receives **`HTTP 404` HTML**, retries multiple times, and shows: *"We couldn’t check account availability. Sign-in, checkout and publishing are unavailable right now."*
   - All backend/Studio/Admin paths (`/api/*`, `/desk/*`, `/activate/*`, `/review/*`, `/admin/`) return **`HTTP 404` HTML**.
2. **Legacy staging Worker** (`https://shubhavele-customer-staging.bhaivatech.workers.dev/`) is an **older build**:
   - Homepage (`/`) has **no `Sign in` link and no `Try Naadu editor` button**.
   - `/api/auth/capabilities` returns `{"google":false,"password":false}`.
   - `/api/auth/get-session`, `/api/session`, and `/api/admin/commerce` return **`HTTP 503 {"error":"test_feature_not_connected"}`**.
   - `/desk/*`, `/activate/*`, `/review/*`, and unknown paths return **`HTTP 200` homepage (soft 404)**.
   - `/robots.txt` still leaks `https://4325-agrda7wchqfdodrxm2r744fow4.instabox.tech/sitemap.xml` and `/research/competitors/` still returns `HTTP 200` (`68,169B`).
3. **Why the full stack isn't live yet:** `deploy/customer-staging/PILOT.md` (Access, D1, private R2, `IDENTITY`, `STUDIO`, `OPERATOR_ACCESS`, auth secrets) has **not been deployed yet** (`A3-DEF-016`, P0).

## 17-Item Executive Summary

1. **Latest GitHub integration SHA:** `0077e83eb4755e32501297bab9a292a3c6fe0c0a` (`integration/customer-studio-qa-20261224`). Note 4 unmerged commits (conflict-free dry-run): Agent 1 `cc12d8a` (`7fb730c`, `cc12d8a`) and Agent 2 `d1bbf5f` (`ea2aa83`, `d1bbf5f`).
2. **Actual deployed SHA:** **Not directly exposed / unverifiable from HTTP headers.** Behavioral fingerprints prove Pages matches the newer `0077e83`-era build (with `Sign in` + `404` on `/research/competitors/`), while `shubhavele-customer-staging.bhaivatech.workers.dev` is an older pre-`1b985a6` / pre-`76e597a` build.
3. **Customer login URL & result:**
   - `https://integration-customer-studio.shubhavele.pages.dev/app/` — **FAIL** (`/api/auth/capabilities` `404` HTML)
   - `https://4ce8fec5.shubhavele.pages.dev/app/` — **FAIL** (`/api/auth/capabilities` `404` HTML)
   - `https://shubhavele-customer-staging.bhaivatech.workers.dev/app/` — **BLOCKED** (`{"google":false,"password":false}`)
4. **Super Admin login URL & result:** Approved private route in `pilot.mjs` is `/admin/` (gated by Cloudflare Access + `OPERATOR_ACCESS` MFA `dashboard.read`; `/api/admin/commerce` disabled in staging).
   - Pages `/admin/` — **FAIL** (`404`)
   - Staging Worker `/api/admin/commerce` — **BLOCKED** (`503 test_feature_not_connected`)
   - Hosted `/admin/` MFA login — **NOT TESTED / BLOCKED** (pilot not deployed)
5. **Studio login URL & result:** Agent 2 `ea2aa83` defines `/desk/sign-in/` and `/desk/home/`; `pilot.mjs` redirects `/desk/` to `/app/?entry=studio`.
   - Pages `/desk/`, `/activate/team/`, `/activate/`, `/review/` — **FAIL** (`404`)
   - Staging Worker `/desk/`, `/activate/team/`, `/activate/`, `/review/` — **FAIL** (`200` soft-404 homepage)
6. **Verified dashboard URLs (hosted):** **None currently working.** All three role dashboards pass in **local** `workerd` / Chromium fixtures only.
7. **Account provisioning availability:**
   - Customer self-signup: **Disabled** on hosted TEST (`password:false`, `google:false` on Worker; `404` on Pages).
   - Studio provisioning: **Local only** (purchase-bound 24h single-use activation link via `/activate/team/`).
   - Super Admin enrollment: **Not deployed** (requires named owner + `shubhavele-operator-access-test` MFA service).
8. **Authentication method for each role (design/local):**
   - Customer: Better Auth email/password (verified) + optional Google OAuth.
   - Studio owner/staff: Shared Better Auth session over `IDENTITY` service binding + `photo_studio_memberships` + purchase-bound activation.
   - Super Admin: Verified Better Auth account + Cloudflare Access + session-bound `OPERATOR_ACCESS` MFA (`dashboard.read` / `studio.manage`).
9. **Agent 1 completion (exact denominators, `work.csv` at `0077e83`):**
   - Formal accepted: **`0 / 112` (0.0%)**
   - Partial implementation (local): **`95 / 112` (84.8%)**; Pending: **`17 / 112` (15.2%)**
10. **Agent 2 completion (exact denominators, `work.csv` at `0077e83`):**
    - Formal accepted: **`0 / 59` (0.0%)**
    - Partial implementation (local): **`57 / 59` (96.6%)**; Pending/deferred: **`2 / 59` (3.4%)**
11. **Overall accepted completion:** **`0 / 171` (0.0%)** (`152 / 171` = **88.9%** Partial implementation; `19 / 171` = **11.1%** Pending).
12. **Hosted verification percentage (authenticated role journeys):** **`0 / 3` roles passing (0.0%)**. Read-only public Pages checks passed for homepage, `/research/competitors/` `404`, and unknown-path `404`.
13. **Scenarios (`execution.csv`):** **`8 / 129` (6.2%) Passed**, **`121 / 129` Not run** in central register. Independent Agent 3 local retests added passing evidence for `AT-B04`, `AT-B06`, `AT-C03`, `AT-C04`, `AT-A06` plus local partial evidence on `AT-A01`, `AT-A03`, `AT-A04`, `AT-B01`, `AT-D01`, `AT-D04` (21/21 workerd suites passed on Node `24.24.0`).
14. **Open defects (`defects.csv` — 20 total: `11` Closed, `9` Open):**
    - **Open P0 (1):** `A3-DEF-016` (no live full-stack TEST Worker with auth/Studio/Admin backends)
    - **Open P1 (0):** Both prior P1s (`A3-DEF-003`, `A3-DEF-004`) independently retested & **Closed**
    - **Open P2 (6):** `A3-DEF-002` (code fixed; live Worker pending), `A3-DEF-013` (code fixed; live Worker pending), `A3-DEF-014` (WebKit `guest-naadu` local image upload), `A3-DEF-017` (4 unmerged commits + `/desk/` vs `/desk/sign-in/` alignment), `A3-DEF-018` (`/app/` normal-load CLS `0.1516`), `A3-ENV-002` (`worker-browser.cjs` HTTP+`<label>`+`webkitdirectory` stall)
    - **Open P3 (2):** `A3-DEF-015` (`/` 7px overflow at 200% text scale) — wait verify exact count with script!
15. **Missing owner decisions:** `16 / 23` open in `decisions.csv` (incl. `D03` languages, `D04`/`D05` pricing & hosting terms, `D07` RSVP, `D09` support/SLA, `D10` privacy/retention, `D13` handover authority, `D18` asset/music rights, `D21` biometrics, `D23` capacity/SLO).
16. **Remaining deployment requirements:** Complete `deploy/customer-staging/PILOT.md` (Cloudflare Access + `ACCESS_ISSUER`/`ACCESS_AUD`, D1 snapshot & 6 app migrations, separate Studio D1 + `PROOFS` R2, `shubhavele-identity-test`, `shubhavele-studio-test`, `shubhavele-operator-access-test` MFA service, `BETTER_AUTH_SECRET`, `AUTH_EMAIL_OUTBOX_KEY`, `RESEND_API_KEY`, optional Google OAuth), merge `cc12d8a` + `d1bbf5f`, and align `/desk/` vs `/desk/sign-in/`. Cashfree remains deferred.
17. **Release recommendation:** **NO-GO for Production and NO-GO for Authenticated Hosted TEST** until `A3-DEF-016` (live private pilot rollout) and `A3-DEF-017` (commit sync & Studio sign-in route alignment) are complete and re-verified on the actual HTTPS origin.
