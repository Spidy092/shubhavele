# Agent 2 · Studio checkpoint

Base 2466b28ea6 on agent2/studio. Work only in studio-source/service and studio-source/agent-2. REQ-127, REQ-109 and shared REQ-025/026. Test synthetic Miniflare D1 with a stale operator, pending applicant, duplicate requests, mismatched purchase, withdrawn or declined request and an approved applicant proceeding through existing activation. No grant from intake. Roll back by disabling intake and retaining the audit rows. Do not revert authorization checks or restore revoked grants.

## Local revision 58b72bc

The assigned queue is a snapshot from the Phase 0 work, backlog and scenario registers in dependency order. It includes 59 primary rows. The baseline reports 51 partial and 8 pending, with 34 awaiting decisions, 22 blocked and 3 ready. No item meets all release gates here. The DEV-09 and REQ-127 changes below await integration. REQ-109 remains partial. Original main, pilot/owner-studio-28, development/customer-platform and test/customer-cloudflare had no new Studio path deltas in the branch comparisons against their merge bases. GitHub returned no open PRs. No separate original archive or patch was located in the checkout.

## API and permissions

These are local proposals. Only the test fixture enables them. Use Node 24 and run `npm ci --no-audit --no-fund && npm test` from studio-source/service with a writable npm cache. The tenant Workerd fixture loads migrations 0001–0003 then proposed/0004 and proposed/0005 into fresh isolated Studio D1. Keep both feature flags unset outside that fixture until schema, privacy, retention and operations review. No change to the application database. Rollback disables the two routes and preserves records. No credentials, communications, dependency or model additions.

All writes use same-origin JSON and verified session identity. Signed out returns 401. Operator actions require both team authority and an active operator record. Membership changes check the operator again within SQL. Owner revocation blocks new membership grants on activation-backed studios. Existing staff removal and whole-Studio suspension are separate operations. The stale-operator test simulates a cached identity, not a timed interruption mid-write.

### REQ-127 · STUDIO_REQUESTS=enabled

- POST /api/studio-requests with {"name":"Fixture"} returns 201 with id, name, state and submission and decision timestamps. Same pending name returns 200. Another pending name returns 409. GET shows the applicant's latest 20. Read status before retry following an uncertain response. Repeating after a final decision starts a fresh application.
- GET /api/team/studio-requests?after=0 returns up to 50 pending rows with applicant IDs. The operator prepares a Studio using the existing verified purchase path. POST /api/team/studio-requests/{id} with {"state":"approved","studioId":"prepared-id"} or {"state":"declined"}. The applicant may POST {"state":"withdrawn"} to /api/studio-requests/{id}. Only one decision wins. Mismatched purchase, self-review, reused Studio and terminal records return 409. Applicants receive no role, purchase details or token.
- Intake records an advisory decision. Existing team preparation and token issuance remain authoritative and independent. Declining an application does not cancel a separately issued link. Review whether intake should be mandatory before connecting operator UI.

### DEV-09 · STUDIO_BOOKINGS=enabled

Only active Studio owners may use /api/studios/{studio}/bookings. Other users receive 404. POST to /{bookingId} under that base with a stable path-safe key and JSON such as
```json
{"expectedRevision":0,"projectId":"p","ceremony":"Morning","starts":1800000000000,"ends":1800003600000,"crew":["verified-subject"],"state":"tentative","terms":"Fixture agreement"}
```
The API uses UTC epoch milliseconds and half-open intervals. GET the base with from and to for overlapping bookings. Narrow intervals over 100 results. GET /{bookingId} for newest revisions first, then pass before equal to the last returned revision for older pages. Use the current revision for edits. Keep the project fixed. Enquiries do not reserve crew. Tentative and confirmed ceremonies reserve active staff within the same Studio only. Concurrent conflicts return 409 with up to 20 overlapping functions when still visible. Terminal updates require expectedRevision and state delivered (confirmed only) or cancelled with reason. Terms persist in history. Optional depositReference is external text only. There is no collection, refund, capacity purchase, entitlement or project grant. Reservation policy is provisional. Confirm conflict and cancellation rules and event time zone presentation before rollout.

## Agent 1 integration request · recorded here, no external delivery

REQ-025/026/091/127 and DEV-09. Keep the existing IDENTITY binding GET /api/auth/get-session with Cookie and Accept application/json. Require 200, verified user.id matching session.userId, and unexpired session.expiresAt. Unavailable or inconsistent identity denies access. Confirm private TEST origin, session invalidation, operator subject and verified purchase reference mapped to owner subject. Review the two isolated schemas and flags with the integration owner. No shared edits. See tests/studio-auth-boundary.workerd.test.mjs and studio-source/service/tests/tenant-workerd.test.mjs for synthetic contracts.

## Resume order

1. REQ-127 and REQ-109. Add desk request, withdrawal and operator queue controls with stale response recovery. Test same-session loss during writes, suspension across staff and reviewer passes, and restoration without reviving separately withdrawn rights. Resolve retention before durable intake. Decide whether prior team approvals must be associated with intake.
2. DEV-09 and REQ-092. Connect calendar and project forms with a per-function time zone, conflict resolution, accessible cancellation history and six-width browser checks. Review handling of unassigned bookings, delivery and external deposit references. Keep D19 trial rules and D13 invitation custody separate.
3. DEV-10/12/13. Rehearse revoked proof access and exact selected revision through album review in separate clients. Then cover invitation handoff, durable transfer, manual delivery and QR withdrawal. Use the queue for dependencies. Capture/processing tests are synthetic. Physical cameras, paid compute, production, customer contact and real biometric processing remain outside this run.

Independent diff review identified duplicate approval, missing history pagination and absent request delete protection. All three were corrected. Conflict details now identify ceremonies. Final revisions still require independent acceptance. No hosted, physical, biometric, market or commercial qualification is claimed.

## Verification for the local implementation

- Service npm test passed 85, including tenant concurrency, request approval and purchase-bound activation, crew reservations, immutable cancellation and project isolation. Baseline passed 82.
- From the root, node --test studio-source/capture/tests/*.test.mjs studio-source/processing/tests/*.test.mjs (concurrency 2) passed 151. The studio-auth-boundary, studio-context and studio-project-read Workerd suites passed 4 using system Chromium.
- bash scripts/ph0/run.sh passed 11 Python tests and 95 + 10 Node tests. npm run check reported 521 files with zero errors, zero warnings and 125 hints. npm run build produced 42 pages. PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm test -- tests/little-moon-details-access.spec.ts passed 4. Zero failures or skips in the selected runs. The browser smoke suite covers an invitation, not the proposed Studio API screens. Full browser matrix and mandatory field journeys remain open.

See [current coordination](../../docs/agents/agent-2/status.md) and [shared authentication response](../../docs/agents/agent-2/integration-requests.md). Original 360 passing checks remain historical evidence.
