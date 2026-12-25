# REQ-076 · Connected local rehearsal

Agent 1, PR #184. Base `10d50d593dd35134fd64229730fd9ce922141d88` incorporates #183. Original submission `db0b77ecb316ab0158ea75b3710286edb7737b00` and [previous evidence](../guestbook-wave4/README.md) remain intact. [Decision](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064258260) and [coordination](https://github.com/Spidy092/shubhavele/pull/184#issuecomment-8067449191). Acceptance stays open.

## Integration boundaries

* Agent 2 can import `routeGuestbook(request, db, surface, policy)` from `workers/application/guestbook/routes.mjs`. It returns null synchronously for unrelated routes. Select the surface in trusted code. Owner routes use `/api/invitations/:id/guestbook` with surface `owner`, existing verified getIdentity and separate direct ownership proof. Guest routes use `/i/:publicId/guestbook` with surface `guest` through an authenticated internal boundary. Keep application DB authority out of public delivery. Never expose the synthetic test policies. Preserve the Wave 4 request and adapter contract. Count all Unicode code points including outer spaces. The service stores submitted text exactly.
* Set policy.delivery to `deliveryGate(publicId, readCurrent, controlledAuthority)`. On each call readCurrent(publicId) must supply current kind, publicId, numeric generation, revision, expiresAt (milliseconds or null) and explicit access (public or controlled). Map R2 revisionId to revision. Resolve access independently. Missing proof denies. For controlled invitations supply numeric accessRevision and bind controlledAuthority(req,id,generation) to #47 resolveControlledInvitationAuthority(req,env,id,generation). Preserve scoped cookies. Host readiness must cover publication and withdrawal on both surfaces. No legacy fallback.
* SYS-B and SYS-F can import `mountInvitationGuestbook(section, {view,id,locale,reviewed,subscribe,account,invitation})` from `src/lib/guestbook/mount.mjs` plus `src/styles/guestbook/panel.css`. Use view owner with internal id, account ID and display title, or guest with public id only. Mount only on eligible invitations. subscribe(callback) wires access and publication invalidation and returns cleanup. Invalidating clears drafts, consent and cached rows. Dispose with the returned function before switching identity or invitation. Shared navigation, template invocation, invalidation transport and CSP review remain outstanding. Do not change immutable guest HTML in transit.
* SYS-A supplies reviewed packs with a nonblank reviewRef and every label through D03. English is the baseline. Kannada and Hindi remain drafts until fluent and host review. Consent is approved separately per immutable policy and display language.

## D10 handoff to Agent 3

### GB-1 · Checkpoint and restore

The optional `checkpoint.sql` belongs only in a separate maintenance D1 outside the application restore set. Never mount it in a public Worker. Use separate bindings, storage and recovery controls. Object identity alone cannot prove this separation. The synthetic fixture uses a third D1, separate from application and access storage.

1. Quiesce writes. From the trusted current application source call `suppressionPage(db, after, limit)` starting at zero. Await `checkpoint(archive, ids, nowMs)` before recording the returned after cursor. This idempotently stores only opaque message IDs, sequence and recording time and verifies membership in the same archive batch. An empty page leaves the cursor unchanged.
2. Hold ready false during recovery. Validate external completeness independently. Start `checkpointPage(archive, after, limit)` at zero using its own cursor. Replay each page with `reconcile(restoredDb, ids, nowMs, archive)`. Never use an application cursor on the archive. Validate ownership, current publication, access revocations and absence of suppressed bodies before reopening. Missing, stale or partial proof keeps recovery closed.
3. For scheduled expiry call `reconcile(db, [], nowMs, archive)`. Before deleting any expired rows the function checkpoints their IDs. Suppression updates, event cleanup, message cleanup and a post-state query share one application D1 batch. The receipt gives expired, eventsRemoved and remaining. Repeat while remaining is true. The two databases do not share a transaction. A failed application batch can leave conservative external entries. Retry with the barrier closed. Use a trusted clock and approved service TTL only.

### GB-2 and GB-3 · Audit and retention

Pages accept 1–1000 rows, deduplicate IDs within a page and advance over every scanned event. Cross-page repeats are safe. The optional schema rejects event updates. Restrict deletes to trusted expiry maintenance. Keep the independent archive through application rollback. Disconnect mounts before disposable application reversal.

Moderation history has no message bodies. Historical owner IDs remain until message expiry, when maintenance deletes associated events. Earlier actor erasure, archive retention and disposal, withdrawal handling, notice timing, scheduler operation and backup completeness still need Agent 3 and controller approval. No live bindings, blanket actor retention policy or guessed retention durations. A local checkpoint test cannot certify operational durability.

## Local evidence

Run `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium GB_CAPTURE=1 node --test --test-concurrency=1 tests/guestbook/*.test.mjs` from the root with locked dependencies. Chromium 156.0.8078.79, Node 24.22.3. Only synthetic fixtures.

| Exercise | Observed boundary |
| --- | --- |
| A–G | Chromium mounts both panels in fixture shells over Workerd and D1. Enable, keyboard submit, lost acknowledgement, retry with one pending row, exact review, approve, public read, removal and empty reload. |
| H–I | Second enabled invitation has no first-invitation rows. Browser disable blocks a subsequent Worker submission. |
| J | Separate D1 snapshot before removal, independent suppression export and replay, empty read and null body. Additional coverage exercises deletion, repeated export, pagination and expiry. |
| Application | Real local signup, captured verification, sign-in, claim, getIdentity, full migrations and delivery Worker. Synthetic R2 and publication_live fixture, explicit test-only direct provenance and admission. Exact whitespace, pending and approved reads, deletion, stale R2 generation, missing object and revoked session. |
| Protected | Dedicated access D1 and actual #47 resolver on both methods with synthetic session, followed by revocation. No hosted route tested. |

These tests compose guestbook adapters locally. The shared dashboard and guest template do not invoke them yet. No production readiness claim.

| Width | Guest | Owner |
| --- | --- | --- |
| 320 | [Approved](guest-320.png) | [Queue](owner-320.png) |
| 360 | [Approved](guest-360.png) | [Queue](owner-360.png) |
| 390 | [Approved](guest-390.png) | [Queue](owner-390.png) |
| 768 | [Approved](guest-768.png) | [Queue](owner-768.png) |
| 1440 | [Approved](guest-1440.png) | [Queue](owner-1440.png) |

## Verification on the refreshed branch

Implementation commit `f935539916d431967f0e81c6bd6017253e2cfe72`. Final focused run passed 11/11 with zero skips. The application test passed again after removal of an unused test parameter. Phase 0 passed structural checks, 12 Python tests and 119 Node tests. Both builds generated 43 pages. Recursive comparison found differences only in 36 calendar files. All 37 calendars matched after normalizing DTSTAMP. No shared page or browser spec changed.

Both main and the integration worktree passed 113/114 customer tests with zero skips. The sole difference from the expected list at tests/application.test.mjs line 219 was the same additional invitationCreateIntentVersion key. Agent 2 owns that assertion. The earlier TypeScript errors were absent after #183. No change to customer-support-client.

Independent review of the ten captures found no clipping or missing glyphs and identified a focus contrast issue. The offset outline now uses the panel ink. Keyboard focus was checked again in Chromium. Impeccable source scans of both guestbook UI directories returned empty arrays. Rendered scans of both serialized panel fixtures at 390 and 1440 flagged only the existing cream palette. Set GB_AUDIT to an existing local directory to regenerate the synthetic HTML snapshots. No static template or brand redesign.

Final Astro check across 811 files returned zero errors, zero warnings and 165 hints. See the [full Chromium comparison and test names](browser.md) for both 497-test runs and the separate 8/8 serial retest.

## Privacy follow-up after fc7b92d

12/12 guestbook tests passed with no skips, including Chromium, restore after source expiry, bounded duplicate export, missing checkpoint refusal and a forced mid-batch failure with rollback. Astro check passed with 165 hints and the build produced 43 pages. The repository-wide comparison above belongs to the earlier Wave 5 run.
