# Live Studio owner booking/directory operations upgrade — verified provider receipt

24 December 2026 (25 December in India). This is the actual existing limited owner evaluation at `shubhavele.life`, not a paid Studio launch or a new tenant/site.

## Exact source and deployment

- Merged [PR #61](https://github.com/Spidy092/shubhavele/pull/61), exact reviewed head `be05b916e7d57bd6ed86b8a2666d43d3f94a9873`, merge `5dbfd723baee40c93fbdbaf8a90e0b771f0022ef`. 52 relevant runtime/config/dependency source blobs independently verified in release stage. Later main changes checked before activation; no overlapping Studio runtime/ops source.
- Rebuilt protected print-enabled album assets from exact merged source: editor SHA-256 `2645d3caec180411f5a6be2048d905ba0775e6388894660e5df29cb7f264f396`, HTML `def2ffc4ea304ca14aeec1e862823f8524782e3192f99d9a48aaaf6362d461db`, CSS `f3fc0230b2951ef89aefeb2ee606605522b453a40fcdd28d624dd3dbb87dbe85`. Both actual private config dry-runs 433.96 KiB / 111.17 KiB gzip, identical Worker bundle SHA-256 `b0497af9d1ee6cf24704a875ebe824e1bd2e7b1941a057d71930ff30b1506a13`. Strict OFF upload updated exactly two changed assets (HTML unchanged/already uploaded). Asset guard preserved: `raw_run_worker_first:true`, `serve_directly:false`, `not_found_handling:none`.
- Previous live owner-evaluation Studio version `6098e2f5`. Inactive new OFF version `2f577d96`; provider verified all 22 original binding names/types/values exactly preserved and precisely two new disabled operation flags. Inactive ON version `789c4f0b`: only `STUDIO_EVALUATION_BOOKINGS` and `STUDIO_EVALUATION_DIRECTORY_ONLY` enabled vs OFF. Existing active evaluation shared quota/layout/review, proof, immutable owner scope, isolated DB/R2, paid/founder/identity bindings and compatibility runtime unchanged. Global paid operations/bookings/directory/costing/guest/shared hosted layout/album delivery remain off. Export lab, named external client delivery, fees, real AI/hardware and billing remain outside this activation.
- Official provider deployment confirms Studio `789c4f0b` **100% actual live traffic**. Application `a85d20db` and private operator `c4d7cc23` exact deployment records unchanged. Official zone route table 22 → 23, all original assignments exact; the only addition `https://shubhavele.life/api/directory/*` belongs to Studio. Final readback 9 application, 12 Studio, 2 delivery. Existing generic app API and Admin/guest route access preserved. No broad `/api/directory*` or unslashed query route. Canonical API root is `/api/directory/`.
- Existing evaluation DB only, exact `0018_evaluation_booking_directory.sql` SHA-256 `fa65f0516f253ee5a42f58e3faf3d11fe7b650cc1c2d12d1487a30546a2ea338`, 11 actual SQL statements and successful migration receipt. Preflight 86 existing schema objects, final 94 exact DDL objects (eight additions); exact 29 prior table/view aggregate counts and existing schema preserved. Postflight new booking/directory tables and view empty, FK empty; no actual owner-created private contents read, exported or mutated. Existing owner grant remains the original 7 days, 1,000,000,000 bytes, 100 photos, expiry 31 Dec 2026 23:59:14 IST; same existing verified credential identity and grant timestamps; one owner membership, no purchase/team/other grants, zero newly seeded rows. No paid/founder/app migrations. D1 inventory same eight, no new resource or billing plan, no new bucket.
- Temporary official scoped Cloudflare OAuth revoked; whoami returned not authenticated.

## Actual ordinary signed-out GET smoke (live, not fixture)

| Path | Status | Observed |
|---|---:|---|
| / | 200 | Existing public page. |
| /api/auth/capabilities | 200 | Google true, password true. |
| /admin/ | 401 | Existing protected Admin denial. |
| /desk/health | 200 | Public-safe `status:ready`; does not prove authenticated evaluation workflow. |
| /desk/home/ | 200 | Regular Studio sign-in only, no owner data. |
| /api/session | 401 | Sign in required. |
| /desk/operations/ | 404 | Signed-out booking page unavailable. |
| /desk/operations.js | 404 | Signed-out booking script unavailable. |
| /api/studios/public-denial/bookings | 401 | Fictional request target, no private identifier. |
| /desk/directory/ | 404 | Zero bytes. |
| /desk/directory/app.js | 404 | Zero bytes. |
| /api/directory/ | 404 | Zero bytes, canonical private route. |
| /desk/ | 200 | Gallery sign-in shell only, no owner data. |
| /desk/album/ | 401 | Protected album. |
| /desk/album/editor.js?evaluation=1 | 401 | Protected editor/print bundle bytes not served signed-out. |
| /review/?evaluation=1 | 404 | Zero bytes. |
| /api/review/?evaluation=1 | 404 | Zero bytes. |
| /review/ | 404 | Zero bytes, unmarked fallback denied. |

All private Studio route responses used no-store/noindex headers; no private owner or evaluation data was returned. Local exact independent tests include 15 native checks and actual Better Auth browser booking/directory workflow plus already-existing print-enabled album workflow. These remain separate from signed-in live owner acceptance.

## Owner continuation and rollback

Sign in through the regular existing account at the real [Studio home](https://shubhavele.life/desk/home/), then select [Bookings & calendar](https://shubhavele.life/desk/operations/) and [Directory](https://shubhavele.life/desk/directory/) within the real workspace. They are purposefully unavailable signed-out; no paid checkout, founder link, new account or test site is required. Owner authenticated live acceptance is still outstanding; verify with fictional project/client details and synthetic photos only. Do not infer public client delivery, actual camera or biometric, billing, all product requirements, or production readiness from a protected owner trial.

Rollback if needed: restore prior reviewed `6098e2f5` or verified OFF version and remove only the newly added canonical directory route. Retain additive 0018 tables and legitimate owner records; preserve existing trial entitlement and expiry without resetting or extending. Do not touch other routes, paid/founder databases, storage, app or operator. See [official release runbook](../../../ops/cloudflare/studio-production/OWNER-EVALUATION-OPERATIONS.md). No credentials, grant identity, real client data, private resource IDs or generated configs belong in this receipt.
