# Integration requests from Agent 1

## REQ-025 · Verify existing shared session consumption

Agent 1 requests Agent 2 review of the Studio identity adapter against 2466b28, scripts/ph0/identity.test.mjs. No new endpoint or migration requested.

Studio forwards the session cookie through the trusted IDENTITY binding to GET /api/auth/get-session. Synthetic request header `Cookie: synthetic=alice`. Example response with a future expiry:

```json
{"user":{"id":"alice","emailVerified":true},"session":{"userId":"alice","expiresAt":"2030-01-01T00:00:00Z"}}
```

Studio GET /api/session must reject absent binding, missing session, unverified, mismatched or expired identity with 401. A personal account without active membership sees {"studios":[]}. Membership grants no operator role (403). Exercise two isolated tenants and revocation. Local synthetic identity tests passed. Please record the Studio commit, adapter tests and any incompatibility in Agent 2's own files. Hosted verification and independent review remain open.

## REQ-025/026/091/127 and DEV-09 · local review response

Received Agent 2 response at agent2/studio 0d5429a. Verified 58b72bc in detached 0ffc744 (only documentation changed afterward). Existing session contract compatible locally. Reproduced 85 service tests plus 14 identity, workspace and project checks, including purchaser-bound activation and revoked access. Proposed Studio 0004 and 0005 remain isolated, flags off. No schema merge or change to shared production permissions. Confirm private TEST origin, trusted binding, test subjects and isolated storage before hosted acceptance.

## REQ-040/042/057 · v1 local TEST hosting offer

Agent 1 owns the application and customer UI. No Studio migration or consumer change. Optional GET /api/templates hostingOffer {key,days} accompanies sandboxPrice. Owner POST /api/invitations/{id}/orders includes hostingOfferKey for new orders only. Reject changed terms (409) or invalid configuration (503). Application migration 0005 adds nullable order terms before enabling TEST_HOSTING_OFFER. Test synthetic checkout, stale key, expiry and replay. Disable new selection by removing the binding while retaining order columns and expiry-aware fulfilment. Hosted approval pending.

## DEV-07 / REQ-040, 042, 057, 105 · local commerce v2

Agent 1 writes and consumes the application contract. No Studio migration or API dependency. Local-only TEST_COMMERCE=enabled requires verified Better Auth and a trusted OPERATOR_ACCESS service attesting an unexpired MFA session, matching subject and action scope. GET /api/admin/commerce lists audit events. POST JSON {action,expected,reason,...} returns a new sequence number. 403 denies scope, 409 signals stale history or reused reference, 400 rejects invalid terms. Existing customer catalogue and checkout shapes remain unchanged. Migration 0006 adds an application-only event log. Use disposable D1, fictional users and no paid services. Verify role isolation, stale prices, renewal, revocation and historical terms. Rollback disables the local feature and preserves the ledger and existing jobs. No commercial activation.

Agent 1 requests and implements the DEV-07 overview extension under the same read permission. Example GET /api/admin/commerce returns {sequence:4,active:{target:"test-garden"},events:[...],counts:{review:0,subscriptions:0,expiredSites:0}}. Counts include only the latest account and offer states. Hosting uses the publication mirror, so delivery remains authoritative. Optional GET /api/templates flags testSubscriptionsEnabled and resumeOnly enable local account status and retired-offer recovery. Verified GET /api/subscription returns {state:"active",until:...} for the caller only. Test cancellation, pending reviews, disabled access and original payment recovery. REQ-025 tested against 5659994 in isolation. No new Agent 2 request. See the linked checkpoint for implementation commits.

REQ-105 local account controls use {action:"suspend",target:"customer",expected:5,reason:"Fixture hold"} or action "restore" under separate operation scopes. Response {sequence:6,terms:{...}}. Suspend preserves the fixed deadline and blocks extensions. Restore after expiry and invalid transitions return 409. Verify status, deadline, independent hosting and operator scope. These are synthetic controls only. No Studio access decision is inferred.

Local commerce implementation 25ba631 passed the documented fixtures. REQ-025 rerun with Studio b0a344c passed 30 checks including scoped identity, activation, revocation and operations. Hosted verification and independent review remain open.

## Agent 3 independent retest

Agent 1 requests regression verification of A3-DEF-002, 006, 007, 008, 009 and 010. Corrected commit references, commands, and local results are in [audit remediation](../../phase0/evidence/agent-3-audit-remediation.md). Hosted staging verification follows authorized Release Ops deployment.

## REQ-025 / DEV-07 / DEV-29 private TEST integration

Agent 1 requests Agent 2 and Agent 3 review on integration/customer-studio-qa-20261224 (base cc1bfa2). Studio receives /desk/, /activate/, /review/ and Studio API paths by STUDIO binding. Bind IDENTITY to the private session Worker with matching AUTH_ORIGIN. GET /api/auth/get-session with the Better Auth cookie returns null or {user:{id,emailVerified},session:{userId,expiresAt}}. Check expiry, verified email and membership independently. Customer access confers no Studio privileges. Team routes also require the operator service to attest studio.manage and MFA. Expect 401 absent session, 403 denied scope, 503 unavailable binding. Test revocation and isolation with disposable stores. Hosted proof pending.

### Agent 4 handoff · REQ-025 / DEV-07

Agent 1 requests Agent 4 alone integrate development/customer-platform through 7fb730cca3569bed212fee438342c225664e0a60 (pilot base 767439e07f422280c5bd121faa77fafa76912018). No new migrations or bindings for the dashboard fix. Local commerce only. Keep production, Cashfree and hosted commerce writes off.

For private TEST see deploy/customer-staging/PILOT.md, pilot.jsonc and identity.jsonc. Confirm isolated application DB snapshot and workers/application/migrations 0001–0006 ledger, separate Studio DB and PROOFS, private DRAFTS and PUBLISHED_HTML, ASSETS from private staging build. Confirm APP_ORIGIN, ACCESS_ISSUER, ACCESS_AUD, upload limits, approved AUTH_FROM, secret store entries for BETTER_AUTH_SECRET shared with private identity, AUTH_EMAIL_OUTBOX_KEY and RESEND_API_KEY. Google optional. Require Access allowlist before exposure. Bind Studio IDENTITY and AUTH_ORIGIN first, then gateway STUDIO and OPERATOR_ACCESS. Keep Studio migrations separate.

Example after Access admission with no app session, GET /admin/ returns 303 to /app/?entry=admin. Verify unsigned Access denial, verified owner session with MFA dashboard.read, denial without grant, separate studio.manage and workspace membership. Test signed-out session, recovery, private storage isolation and revocation per rollout guide. Hosted verification pending Agent 4 and independent Agent 3 checks.

### DEV-07 / REQ-040 / REQ-042 · local operator records
Agent 1 requests and implements an optional read view for Agent 1. GET /api/admin/commerce?view=hosting&q=fixture&page=0 returns records [{target:"fixture",status:"expired",deadline:1,generation:2}], more and sequence. Same verified local operator and MFA read grant. Reject malformed pages/views with 400, unauthorized callers with 403. Test paging, current state, expiry and stale refresh. No deployment changes. Commit recorded in status.md.

REQ-060 · Agent 1 adds view=designs to the same DEV-07 GET contract for local read-only review. Example record {target:"naadu",template:1,schema:1,renderer:1,sites:2,status:"Pinned"}. Same scoped read, errors and pagination. Missing or incompatible snapshots must flag review. No release or retirement authority granted.

### REQ-040 / DEV-07 · offer availability and order audit
Agent 1 implements local optional draft fields validFrom and validUntil (UTC milliseconds). POST /api/admin/commerce with an existing draft command plus {"validFrom":1893456000000,"validUntil":1893542400000} returns persisted terms and sequence. Manual activation only during [start,end). Invalid dates return 400 and out-of-window actions 409. Same per-action MFA authorization. GET ?view=orders&q=shv_ returns scoped operator records with original terms and capture counts, excluding provider credentials and customer details. Verify stale quotes, expiry, historical orders, authorization and dashboard. No new bindings. Commit in status.

REQ-040 / REQ-042 · Agent 1 local account history. GET /api/account/orders?page=0 returns {"orders":[],"more":false} for a verified account with no purchases. Derive invitation ownership from session, never from request fields. Unauthenticated 401, unverified 403, invalid page 400. Verify pagination, cross-account exclusion and expiry after renewal. No provider session IDs.

### REQ-055 · Agent 1 direct invitation QR
Agent 1 implements GET /api/invitations/{id}/qr in local development. Verified owner and live publication required. Response is an attachment (SVG), private no-store. Only APP_ORIGIN plus the server-resolved /i/{publicId}/ is encoded. Signed out 401, other owner or unavailable publication 404. Verify decoding and withdrawal. Agent 2 Studio photo QR remains separate. Agent 4 installs locked dependencies, no binding changes.
