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

## Subsequent implementation · supersedes the initial resume order

Use agent2/studio. Do not reset to the original baseline. The queue retains each original ID, dependency, criterion, scenario map and prior notes. A related test does not close the full criterion. The 57 partial entries include isolated policy logic and simulated services. Two Phase 9 features remain deferred. Delivery states are mutually exclusive and separate from implementation depth. No user acceptance or production readiness is claimed.

### 5659994 · Operations

Use the existing root and service lockfiles with Node 24. Run the Studio tests inside studio-source/service. For the operations journey use PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test tests/operations.browser.cjs. It loads proposed 0004, 0005 and 0006 only into disposable Studio D1. The operations route requires STUDIO_REQUESTS, STUDIO_BOOKINGS and STUDIO_OPERATIONS all set to enabled. No changes to shared bindings. Keep disabled in hosted environments.

The owner can create clients and projects, invite account IDs to view project names, revoke assignments, reserve multiple photographers and schedule monthly, seven-day, daily or upcoming views. This is an agenda with range controls. Event time uses an IANA zone, rejecting skipped and repeated wall times. Calendar queries use the browser's local date boundaries. Calendar pages use offset with 100 items. History pages use before. The 103-row calendar and history checks passed. Large concurrent list changes still require refresh. The current intake history shows up to 20 requests. The older mandatory-approval policy question remains open.

GET /api/assignments lists invitations for the bound subject. POST with id accepts within 24 hours. GET /api/assignments/{studio} returns the active owner’s crew and invitations or a staff indicator. Owner POST with projectId and recipient creates a project-only invitation, or remove with the invitation ID ends access. Legacy full memberships remain broader. Operator GET /api/team/workspaces lists activated Studios. POST with studioId and exact revision alternates pause and resume. Pause deactivates members and revokes existing reviewer grants and assignments. Resume restores only retained membership snapshots. During rollback restore or reconcile paused workspaces before removing the operations UI. Preserve events and never re-enable old review passes. Full staff lifecycle and hosted expiry automation remain open.

The Chromium journey covered owner request, operator review, link issue, activation, client/project creation, acceptance/removal, simultaneous booking conflict, adjacent reservation, reschedule and cancellation. It denied a withheld client save during suspension and retained a separate staff removal after restoration. The six 320–1440px captures used the existing desk theme. Independent review caught an obscured schedule, incorrect activated-owner prompt, blank employee state and incomplete revocation handling. These were corrected. The Impeccable launcher could not create its cache, so no detector result is claimed.

### eafc34f · Local rehearsals

service/commercial-review.mjs is deliberately outside Worker routing. A trusted adapter must check actor roles and return current verified rights. reviewTransfer must include source authority and current independent transfer clearance at both decisions. Use a fresh synthetic database. Pricing is a scenario estimate in integer microcurrency, not an order. Supply dated rates and explicitly allocated usage. No current account pricing verified. The official https://developers.cloudflare.com/r2/pricing/ returned 403 during this review. See docs/phase0/evidence/2026-12-22-cloudflare-service-fit.md for historical context only. No price is embedded. Six policy tests passed including stale rights, paid-term change, expiry and conversion. Still missing approved policies, product UI and integration with platform authorization.

From studio-source run node --test capture/tests/*.test.mjs processing/tests/*.test.mjs. 152 passed, including five child-process restarts. Local sink confirmation still requires keeping the original. For private simulated storage see the independent R2 readback tests. No remote durability, camera, live event or cloud-only availability claim.

From processing, use the hash-locked model-fixture/requirements-linux-cp312.txt in an isolated Python 3.12 environment. Run the model asset gate tests and private-livephoto-journey.integration.mjs with that interpreter. Run synthetic-glyph-inference.integration.mjs separately with scikit-learn. The first combined invocation lacked sklearn in the pinned ONNX environment. Separate runs passed 7 asset tests, 2 ONNX and 2 sklearn integration tests. Only generated planar glyphs were processed. The 12-sample fixture measured 3 true and 7 wrong candidates with 5 missed, no releases. These figures do not measure face recognition. No third-party model approved. The manual-photo and guest-status Python Chromium fixtures each passed at 320, 360, 390, 768 and 1440 with no external requests. No physical QR, commercial model, biometric or field qualification.

### b0a344c · Private review and Album

From studio-source run CHROME_BINARY=/usr/bin/chromium node review/worker-browser.cjs. The existing local harness compiles the Album editor in memory using esbuild from the root installation. Synthetic verified operator and purchaser identities, private R2 proofs and D1 are disposable. Across separate browser contexts the couple finalized one of two identical filenames. The owner downloaded the exact manifest, rejected the wrong original, matched the correct SHA-256, placed it on both pages, froze the selection, exported a PDF and lost further export authority on sign-out. The bridge rereads the active selection before placement, saving and export. Proof pixels and drafts are local on the private device. No remote original upload or print certification. Do not share browser profiles.

The initial 34 creative tests returned 28 passes, 5 file-navigation failures and one timeout. Managed Chromium blocked file URLs. STUDIO_OFFLINE_HTML=memory loads the same HTML bytes into a separate offline context without modifying policy. With CHROMIUM=/usr/bin/chromium, seven static/offline checks and two worktable journeys passed on rerun including replay, two-project isolation, browser restart and stale revisions. Direct file navigation remains unverified. The note test now runs separately per width with all five passing. Gallery scale exercises used generated metadata and tiny thumbnails, retained the 2,500 production import cap, and rendered at most 24 images. See gallery/scale.browser.cjs for the measurements.
