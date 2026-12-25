# Agent 3 · Shubhavele Wave 5

## Follow-up on draft #200

The original run below and its logs refer to the recorded heads. After #111 reservation 8071048347, the test-only adapter moved to tests/agent3-wave5-rehearsal.mjs and now reuses #200's evaluateServiceRetentionPolicy and evaluateConsentState. No additional production module. On parent 5337854c604859baf144b8d0dad42a5b8cceb8c4 the existing four tests and A3-01–04 passed 8/8 together using `node --test --test-isolation=none tests/agent3-wave5-privacy*.mjs`. A3-05–06 passed 2/2 with #184 fc7b92d3156c323cd6007a42d2b9d691ef3a488a and #182 75e6925a6dc53ee7fa4f3c05534a24aa8772b194 in a disposable overlay. The explicit rehearsal now uses /api/invitations/a/guestbook and /i/card-a/guestbook. It requires both overlays. The wider matrix was not repeated for these changed heads. See [current guestbook review](https://github.com/Spidy092/shubhavele/pull/184#issuecomment-8070613804) for outstanding findings.

## Original evidence

**Hold activation.** Local review on main `10d50d593dd35134fd64229730fd9ce922141d88`. GitHub #111 refreshed through comment 8067521571. Applied owner decisions D06/D07/D10/D22, 8064258260, 8064376967, 8064390755, 8064420242 and 8064455402. See [scenario register](register.csv). Entries show bounded exercises of existing scenarios. A passing subset does not complete a scenario.

## Compatibility and scope

#182 `75e6925a6dc53ee7fa4f3c05534a24aa8772b194` adds 11 paths from fce16766. All are absent on main. The existing RSVP handler, export helper, custom-domains, auth, publication and delivery index match that head. No confirmed merge regression. No changes to #182, #103 or #109. GitHub returned no submitted reviews or inline comments on #182. CodeRabbit comment 8066058830 explicitly skipped draft review. The prior #109 findings referenced by #182 are covered by the candidate's own suites. Controller review remains pending.

**Agent 2 handoff** (paths under workers/application unless specified)

* Bind `handleRsvp(request,env,{authorizeGuestSite})` from rsvp.mjs:230–275 only after approval. Null falls through. Keep RSVP_PILOT unset by default. An enabled pilot requires exact APP_ORIGIN, existing auth/session bindings, DB with RSVP schema and PUBLISHED_HTML. Same-origin GET/POST, POST Origin required. Owner paths are /api/rsvp/owner/:site, /events/:event or /households/:household with optional /events/:event appended to the owner site path. Use resolveRsvpOwnerSession at 220–228 and current ownership. Guest path /api/rsvp/respond/:publicId with optional /:event requires a separate household bearer. Callback `(request,env,{siteId,publicId,generation,revisionId})` must independently confirm current public access and return those exact fields plus kind 'public'. Deny missing or private authority. workers/delivery/optional/private-invitation/entry.mjs:139–146 resolveControlledInvitationAuthority(req,env,id,expectedGeneration) checks private origin/path and INVITATION_ACCESS_DB. Its proof cannot satisfy this callback.
* rsvp-workflow.mjs:15,58,100 supplies buildInvitationRsvpView(snapshot,eventSummaries), classifyRsvpSubmission({eventEnabled,householdActive,grantActive,deadlineMs,nowMs,existingResponse,incomingRequestId,incomingDigest,incomingStatus}) and buildOwnerRsvpSummaryWithErasureCheck(db,siteId,generation,{now,includeCsv}). Use current authenticated owner scope before summaries. Keep free RSVP optional, ticketing off and separate per REQ-080, manual sharing only. Classification cannot replace atomic writes.
* rsvp-d10-erasure.mjs:146,336 supplies eraseRsvpHouseholdData(db,{siteId,generation,householdId,actorId,sessionId,reason,idempotencyKey},now,{authorizePrivacyOperator}) with server identity and trusted callback only. Reconcile via reconcileRsvpRestoreAgainstTombstones(db,tombstones,{now}) inside isolation. Require authoritative complete input, ok and no errors before reopening.
* domain-scopes.mjs:107 resolveDomainScopeRequest(db,{featureEnabled,hostHeader,pathname,apexOrigin}) returns deny, apex or scope. customer_invitation_domain serves a customer's invitation, studio_client_invitation_domain serves a Studio-branded client invitation, studio_dashboard_domain serves only the Studio dashboard. No session inheritance or Super Admin. Keep fallback URLs and platform identity. For customer custom delivery use custom-domain-resolver.mjs:34 resolveActiveCustomHostname(env,{hostHeader,pathname,now,apexOrigin}) with DB and explicit CUSTOM_DOMAINS_ENABLED. Require paid entitlement and matching live target. Never turn denial into fallback authority. workers/delivery/index.mjs:30–43 currently reads /i/:id from PUBLISHED_HTML. No shared dispatch was added.

## #184 independent review

Head `db0b77ecb316ab0158ea75b3710286edb7737b00`, #111 request 8067190378. Reproduce A3-05/06 with the command below. Agent 1 owns service changes.

1. workers/application/guestbook/privacy.mjs:37–55 orders suppression by increasing seq, returning IDs and cursor only. Lines 17–33 null bodies and actors, then expire messages and events. The event schema in optional-migrations/guestbook/0001.sql stores transitions without text. A3-06 approved two fictional messages, retained a pending third, copied pre-removal rows, removed both, read one per page and interrupted after one update. During isolation the guest read returned 503. Two complete replays returned identical checkpoints and no public messages. Pending moderation and an RSVP sentinel survived. Removing publication_live then returned 404.
2. **Checkpoint limitation for Agent 1 and recovery owner.** Advance the source rehearsal clock to MAX(expires), call reconcile(source,[],now), then suppressionPage(source,0,1). It returns empty IDs and cursor 0 despite earlier removals. Expiry also removes expired target rows at a consistent clock. This demonstrates loss of historical coverage evidence, not observed resurrection. A cursor alone cannot certify a backup. Keep an independent ordered manifest tied to the exact frozen source and recovery target. Hold readiness throughout, start at zero per restore, retry interrupted pages and verify suppressed rows. Reject gaps, missing manifest or extra events. The adapter checks a supplied ledger and never opens traffic. It assumes trusted isolation, matching database lineage, a frozen source, complete manifest and a reliable clock. Durable external evidence and release control remain unimplemented.
3. service.mjs:40–86,105–151 requires configured policy, readiness, live publication, strict delivery or verified direct owner. Guests receive approved bodies only. Missing policy yielded 503, undefined delivery 404, Studio denial 403. Lines 156–178 require explicit consent and book version and bind stored policy to p.ref. Keep that reference immutable per consent revision. The guest submit has a boolean and version, no independent consent revision token. Agent 1 and Agent 2 must verify stale consent across policy changes before activation. No RSVP authority flows from guestbook.

## D10 and cross-product handoff

The local rehearsal reuses retention.mjs:16,106. No policy means no visibility or deletion review. The numeric test interval is synthetic. Eligibility only requests review. Preserve the existing five-copy inventory (retention.mjs:46–96), actor, purpose, consent version, withdrawal, notice and revocation evidence. Guestbook uses its own configured TTL. No shared duration was inferred. Tests A3-01–04 exercise scope, explicit consent, revision, current role, revocation, separate services and private receipts. This is a simulation of externally supplied authority. Historical receipts are preserved by leaving them untouched.

* G and Agent 2 own the connected relationship gap. studio-source/service/project-invitation-association-fixture.mjs:50–65,76–121 records history including withdrawal. It grants no custody and performs no dependent revocation. Require current explicit rights, exact consent version and withdrawal propagation before any restored role is usable. See #111 comment 8067463916. No connected withdrawal pass claimed.
* L's customer-support-entry.mjs:49–55 checks requester plus acknowledgement code and reads the requester-scoped record. A case number alone grants nothing. site-continuity.mjs:43–70 rechecks snapshot, publisher, term and deadline. The #163 exercise preserved funded bytes and expiry after membership lapse. An intent receipt is insufficient for publication.
* #112 isolation evidence is included in restore.log. No live recovery, provider calls, charges, notifications, schema rollout or route changes. No shared runner, status or requirements edits.

## Execution register

Node 24.22.3, locked npm dependencies, local Miniflare and system Chromium. Main plus the 11 #182 additions and #184 guestbook service/schema, harness, journey, locale/panel and CSS only. No additional combined candidate SHA was designated. Main's workflow-only verification 51790917623 is controller evidence and was not rerun here. The two open draft overlays exercise compatibility only. Retain existing workflow and run these commands in a disposable checkout with those overlays for the corresponding lanes.

```bash
npm ci
npm run check
npm run build
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium
bash scripts/ph0/run.sh
node --test --test-concurrency=2 tests/{agent3-wave3-rsvp-domains-overage,agent3-pr109-final-verification,owner-decisions-batch5,customer-rsvp,custom-domains,rsvp-export-and-ui}.workerd.test.mjs
node --test tests/guestbook/journey.test.mjs
node --test tests/agent3-wave5-guestbook.rehearsal.mjs
node --test tests/agent3-wave5-privacy.test.mjs scripts/ph0/restore-isolation.test.mjs studio-source/recovery/tests/{synthetic-restore,shadow-route-fixture}.test.mjs
node --test --test-concurrency=2 tests/{customer-create-intent,customer-test-account-recovery,guest-pending-account-recovery,private-invitation-access,publication-recovery-history,publication,site-continuity,operator-pricing,business-settings,studio-trial-validation,customer-support-entry,support-intake-receipt-status,native-support-case}.workerd.test.mjs tests/locales-and-retention.test.mjs studio-source/service/tests/{booking-manager-api,booking-manager-contract,project-invitation-association-fixture}.workerd.test.mjs
node --test --test-concurrency=1 tests/{at-b06-direct-publication-fence,customer-create-intent,guest-pending-account-recovery}.workerd.test.mjs
```

Filtered test names and counts are in the adjacent logs. Phase 0 passed, Astro check reported zero errors and 165 hints, build produced 43 pages. Check and build were run during overlay verification before final test edits. No full Playwright sweep.

* focus 21/21, gb 8/8, ind 2/2, restore 19/19 including four independent tests. Standalone privacy suite also passed on clean main with only Agent 3 files.
* matrix initially 76/80. Missing Playwright bundled executable blocked three browser checks. Clean baseline without dist also failed navigation. After building and selecting system Chromium, retry passed 6/6 including all three, a repeated native case and two AT-B06 cases. Effective matrix 79/80. No new confirmed product regression.
* Original failure on main and overlay at tests/business-settings.workerd.test.mjs:91 expected 18 settings and got 21. J owns #196. Separate exact ab3677236a0b3de4d2c172cdc2fd0d2949becb30 passed 1/1 under the existing native command. Keep open pending integration. No test or seed edit here.
