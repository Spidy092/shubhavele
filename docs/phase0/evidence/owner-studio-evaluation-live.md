# Live private Studio owner evaluation — provider receipt, 24 December 2026

This records the normal Studio application's limited owner evaluation on `shubhavele.life`, not a test/founder-site release or a public paid Studio launch.

## Exact source and scope

- Git source: [222bbc50d053ad9db40df08275afdc541522d87e](https://github.com/Spidy092/shubhavele/commit/222bbc50d053ad9db40df08275afdc541522d87e); reviewed owner-evaluation PRs #30, #31, #34, #38, #40, #41, #43, #44. Clean release staging matched 46 relevant source/test/config/asset blobs.
- Private static ALBUM_UI editor, HTML, CSS: SHA-256 `711797ff2ab64e7498e398e6337e4533bca22df1617051a161bad402df3a09c4`, `def2ffc4ea304ca14aeec1e862823f8524782e3192f99d9a48aaaf6362d461db`, `074d3f2e7b4eb98a3dcef6338fb84dec87f802d33fb7d75107810549df4cbda1`. Actual off/on Wrangler dry runs: 377.12 KiB, 96.68 KiB gzip; identical bundle SHA-256 `0e052648867033654873dc2d88c69754c54a4dbc3fd0117bfa259c5d8c1c0f1d`. Three assets uploaded; provider metadata `raw_run_worker_first:true`, `serve_directly:false`, `not_found_handling:none`.
- Existing Studio previous rollback version: `a91a3731`. Inactive flag-off staged version: `410b4d33`. Final flag-on version: `6098e2f5`, **100% live Studio traffic**, independently confirmed via official deployment readback. Application version `ea723603` and deployment ID unchanged. Existing application/delivery/Studio route assignments preserved.
- Dedicated new isolated evaluation D1 and private R2 Standard in APAC; no public development URL or assigned custom domain. Current Free-plan capacity checked before creating resources. R2 account-wide limits remain shared; no paid plan enabled.
- Ten ordered application migrations (0001, 0002, 0003, 0009, 0011, 0012, 0013, 0015, 0016, 0017) applied to the isolated evaluation D1 only, 103 actual SQL statements executed. Readback against disposable exact-source SQLite rehearsal confirmed 86 schema objects, 29 domain tables/views all empty before grant, exact DDL text, `PRAGMA foreign_key_check` empty, and `photo_album_history` uses the time-aware membership view. No paid/founder DDL or data copied. The 0017 optional isolated layout SHA-256 is `0f74a34959def34540d8c87dcb6d108efce5e37adb0677ce79ecc0e9a31d6d5a`.
- Exact existing verified credential owner account identity was checked without exposing it. Zero active paid Studio memberships. One atomic, non-purchase singleton grant, one effective owner membership, one workspace. Owner-authorized system marker `owner-evaluation-provisioner`. 7 days, exactly 1,000,000,000 bytes / 100 photos, shared accounting starts at zero; expiry 31 Dec 2026 23:59:14 IST. Readback: zero verified purchases/team operators/real photos/layouts, FK empty. No other person or workspace grants.
- Evaluation-only owner, private review, shared accounting and hosted layout gates enabled. Paid shared/layout/hosted-delivery flags remain off. No external named-client hosted review, payments/subscriptions/real biometric processing activated. Existing founder route behavior preserved. Preview and workers.dev URLs remain disabled.
- Official zone route table 18 → 20: only `https://shubhavele.life/review/*` and `https://shubhavele.life/api/review/*` added, both owned by Studio. Do not add broader prefix; API uses the canonical slash before query string. Existing 18 route assignments unchanged, including generic app API and guest delivery.
- Temporary official Wrangler OAuth access revoked after verification; whoami subsequently reported not authenticated. No secrets, private identifiers, database/storage identifiers, grant SQL, or generated manifest values belong in this receipt.

## Actual ordinary signed-out HTTP verification (live, not fixture)

| Path | Actual | Evidence |
|---|---:|---|
| / | 200 | Public invitation homepage returned. |
| /api/auth/capabilities | 200 | Google and password true, cache no-store. |
| /desk/home/ | 200 | Actual Studio sign-in page, Google/sign-in/email/password present; no owner identifiers or evaluation data. Cache no-store, noindex. |
| /api/session | 401 | Sign in required; no-store, noindex. |
| /desk/album/ | 401 | Same sign-in-required response. |
| /desk/album/editor.js?evaluation=1 | 401 | Protected editor bytes not exposed. |
| /review/?evaluation=1 | 404 | Zero bytes, no-store/noindex. |
| /api/review/?evaluation=1 | 404 | Zero bytes, no-store/noindex. |
| /review/ | 404 | Zero bytes, no-store/noindex. |
| /api/review/ | 404 | Zero bytes, no-store/noindex. |

An independent second network produced edge HTTP 403 responses/timeouts, not an application assertion; it stopped without bypassing those restrictions. A signed-out successful response does not demonstrate owner authenticated feature acceptance. Exact native fixture testing in PR44: nine local API regressions and one real-browser two-context workflow with synthetic data, layout reopen/save and PDF. This remains distinct from real owner-hosted verification.

## Owner continuation

Open the real [Studio workspace](https://shubhavele.life/desk/home/) and use the existing verified account via regular sign-in. No founder-only link, new account, paid checkout or separate test site is required. Owner browser must independently verify Studio home, create a fictional project and synthetic proof/gallery/album/layout, save and reopen, and check quota/permissions without exposing client data. Actual named client review, commercial activation, real cameras/AI/hardware/provider, policy and acceptance gates remain separate. Do not mark all backlog requirements accepted from this staged owner-only release.

If rollback required: switch Studio traffic to previous reviewed flag-off or prior version; remove only the two added canonical review routes (not any earlier route), revoke the exact owner evaluation grant if appropriate, and verify paid/founder and application unchanged. Retain isolated data under approved retention policy; do not promise auto-erasure. Do not extend/reissue a trial without verified authorization. Use [OWNER-EVALUATION-RELEASE.md](../../../ops/cloudflare/studio-production/OWNER-EVALUATION-RELEASE.md) for exact source preflight and rollback.
