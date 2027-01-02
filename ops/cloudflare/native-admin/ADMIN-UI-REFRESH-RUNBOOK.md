# Native Admin UI refresh — migration-free release contract

Scope: exact merged Admin entry / normal account continuation at `647d00d98433b370e3acdca7922580e9e8bc7804` after independently reviewed SaveDate PR69 `d93bce27`. UI only; no real Admin enrollment or permissions, no SaveDate owner release activation, D1 migration, routes, secrets, price/payment or live photo changes. Existing real apex only.

## Verified local candidate
- Exact merged source map: 32 Worker import files plus 13 account/MFA/test/package files matched GitHub blobs. Synthetic config generator tests 13/13. Native Admin 18 state/width renders, actual Better Auth native entry 1/1, MFA/browser 4/4 groups after rebuilding with exact main CSS deb4651e. Independent combined SaveDate 5/5 on merged PR69 + PR72. Pinned Worker dependencies Better Auth 1.7.30 / jose 6.3.1 / uqr 0.1.3 and Wrangler 4.173.1.
- Local synthetic production-shaped Wrangler dryrun 2384.91 KiB / gzip 466.95 KiB; SHA-256 `7bacacbcdc0643dc5a549d274e6a40835c4b54cc9ed2b677573d149356aeb909` for `index.js`. Actual credential-free artifact dryrun is distinct from cloud upload.
- Later production Pages 458c85d successful; source compare to 647d00d9 shows 27 changed files, none overlapping application Worker imports or account/MFA/shared SaveDate sources. Recheck current main before release; no blind latest branch.
- Known-good rollback application `a85d20db` active 100%, Studio `789c4f0b`, private operator `c4d7cc23`; 23 zone routes (9 application, 12 Studio, 2 delivery) currently preserved. Free account zone. Browser read-only console app D1 before release: one eligible owner, zero setup keys, factors, challenges, proofs, used codes, price scopes/audit, support/template grants/events/candidates; 12 private pricing drafts. Operator D1: zero subjects, grants, dashboard scopes, audit rows. No actual owner enrollment happened.
- Known-good binding inventory is **22**, not merely the 19 original stage1: 13 plaintext values, four encrypted secret names, one application D1, three R2 resources, one private service binding. Three stage2 UI flags already true, native owner/password/Google settings preserved. Compatibility date 2026-12-01, nodejs_compat, usage_model standard, operator service environment production; no new or unexpected flags.

## Future actual activation (only after explicit authorized scope)
1. Wait for any other Cloudflare scoped session to be revoked. Official temporary Wrangler device OAuth with account/user/zone read and Workers Scripts Write only, mandatory provider Background Access. No D1 write needed: use existing Dashboard console for aggregate-only SELECT readback if required. No route-write token, no billable service, no provider credential disclosure. If consent denied or scope differs, stop. Revoke after verified result.
2. Confirm official Pages production account/MFA assets successful on 647d00d9 or a safe descendant and verify imported runtime/page blobs unchanged. No static rollback needed for this narrowly compatible Worker refresh; if Pages source changed materially, halt for reconciliation.
3. Re-read actual current application deployment list, active 100% location and full active version metadata, and exact route inventory, Studio/delivery/operator versions. Save private provider receipts (0600 files/0700 dirs). Do not print owner ID, plain Google client identifier, credential, database/resource identifiers or customer data. Compare to known-good reviewed a85d20db version metadata and exact verified app D1/account target; stop any mismatch. Existing no-grant aggregate checks, route assignments and no new SaveDate release flag remain mandatory.
4. Invoke `node generate-admin-refresh.mjs PRIVATE_FRESH_METADATA PRIVATE_REVIEWED_ACTIVE_METADATA PRIVATE_TARGET EXACT_REVIEWED_CHECKOUT NEW_PRIVATE_CONFIG`. Private target receipt fields `account_id`, `active_version_id`, `app_database_id`, `app_database_name` (must be shubhavele-live-app). The generator checks all 22 exact names/types/values against existing reviewed active metadata, including the four encrypted names and expected service environment/runtime. It writes no secret values and no route/triggers or DDL flags. No reusing old stage1/stage2 generator (which changes flags).
5. Dry-run the current exact app bundle with pinned Wrangler `deploy --dry-run --config PRIVATE_CONFIG --outdir PRIVATE_DRYRUN_DIR`. Output never transmitted. Match exact artifact SHA-256 7bacacbc… (full above) and expected package sizes; no actual upload on unexpected change. Config/versions immutable. Separate `versions upload --strict --keep-vars --config PRIVATE_CONFIG --message 'Reviewed native Admin entry UX; keep all bindings and no scopes'`. This creates an inactive version; do **not** set traffic yet.
6. Re-read exact inactive version: all 22 binding names, types, plain values and resource identities identical to a85d20db; secret names exactly the same, service environment production, compatibility date/flags/usage model unchanged, previews and workers.dev disabled. Check current active a85d20db still 100%; prior 23 routes all unchanged; no D1 changes, no SaveDate release. Readback must be exact; a failed strict upload or unexpected difference blocks deployment, no workaround.
7. Only upon the verified candidate/no-grants preflight and explicit authorized activation: `wrangler versions deploy EXACT_NEW_VERSION@100% --config PRIVATE_CONFIG --yes`. Do not change routes, cron, D1, storage or other Workers. Postflight provider exact version 100%, all 22 bindings, previous Studio/operator/delivery unaffected; 23 route assignments unchanged, Free plan.
8. Ordinary signed-out apex checks: root 200, auth capabilities Google/password true, `/app/operator-mfa/` 200 and no-store/noindex; `/admin`, `/admin/` Accept text/html 401 branded sign-in page, fixed safe `/app/?entry=admin`, no owner/secret data; explicit JSON `/admin/` and summary 401 error-only; tools/pricing/support/template routes and their APIs remain denied; owner capabilities 404; actual Studio home/desk/session and review boundaries unchanged; guest route unchanged; no SaveDate release editor/capability, no payment or biometric activation. Confirm app D1 and private operator aggregate counts unchanged if needed, without data contents. Actual owner authenticator setup and dashboard scope require separate owner session/approval.
9. If any failure after switch, roll application only to known-good exact a85d20db at 100% via official version deploy (no DDL or route restoration needed). Check provider readbacks and revoke temporary OAuth immediately. Use official Wrangler logout and whoami (unauthenticated); report actual result and user-facing real Admin link. Never claim owner access/grants because the UI exists.

References, official Cloudflare docs verified 2026-12-25:
- https://developers.cloudflare.com/workers/versions-and-deployments/
- https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
- https://developers.cloudflare.com/workers/authorization/workers/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/workers/wrangler/configuration/

Source-only runbook and local synthetic test: `node --test ops/cloudflare/native-admin/generate-admin-refresh.test.mjs`. No private metadata or generated manifests belong in repository.

## Simplified release preparation (source only; not automatic activation)

Main application changes initiate the credential-free release preflight automatically.
They do not authorize an upload, alter production, or enable a new feature. The
staging-only contract `stageApplicationRelease` isolates one existing application
Worker, verifies the exact trusted-main dispatch, independent reviewed artifact,
previous 100% version and unchanged configuration inventory before and after an
inactive upload. It intentionally has no activation or rollback-write path.
Synthetic tests exercise changed predecessor, split traffic, mismatching candidate
and ambiguous upload. The existing atomic-CAS promotion contract is unchanged.

Before connecting a production adapter, review the exact protected environment,
app-only credential scope and ownership, actual private current inventory receipt
(including the unchanged routes, previews, workers.dev, bindings and runtime),
exact artifact/evidence pin, and rollback candidate. Use the existing private
configuration generator and pinned Wrangler. Official `versions upload` creates
an inactive version; a success is not deployment. Do not run triggers deploy,
D1/R2 changes, configuration/flag changes or ordinary `wrangler deploy`.
No credential or private manifest belongs in Git, logs or public CI artifacts.
A failed/unknown upload requires provider readback, not an automatic retry.

After staging and independent readback, the existing independently authorized
manual promotion and signed-out smoke checks above remain available. At the
actual promotion/rollback boundary verify the exact current version and
inventory again; normal provider deployment is not atomic conditional CAS.
Do not wire automatic promotion (including a push trigger) until the reviewed
atomic release contract or a separately approved safe operational contract can
be satisfied. A release must stop rather than overwrite an unexpected version.
