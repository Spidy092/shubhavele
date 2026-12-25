# Wave 2 handoff to the Main Controller · 25 December 2026

## Dispatch update · 25 December 2026, 09:30 UTC

Use [dispatch-review.csv](dispatch-review.csv) for ownership before selecting work from the original queue below. GitHub main advanced to `80eb1b7a116bb6a3dd2552401226844d3734bc31` through #110, #122 and #133. The registers did not change. These merges add QA and design evidence. They confer no production rights or formal acceptance.

**51 local candidates, 25 fixture-only tasks and 95 coordination items.** The update only tightens the original filters. #110's historical 60 rows match the review set exactly. Its 53 integration, three in-progress, one testing and three technical-block classifications describe a separate QA assessment. Keep those labels separate from delivery. The three open defect records touch seven IDs. They are evidence to recheck, not fresh observations of live services.

| Changed recommendation | Reason |
|---|---|
| REQ-036 | A3-DEF-021 concerns hosted review routing. Coordinate with Studio and QA before touching the media path. |
| REQ-060 | A3-DEF-022 concerns the operator sign-in gate. Coordinate with Agent 2 on #141 and #23. |
| DEV-07 | Coordinate pricing-control coverage with #129. |
| LIVE-01 | Preserve synthetic same-name event isolation tests. Physical pairing needs separate D20 device evidence. |

### First local assignment · REQ-061

Keep the owner and predecessor from the queue. Use a fictional requester and explicitly assigned operator. The support intake schema records four help categories. The native case schema accepts eight different categories and requires target and authority references. There is no common category to copy directly. The two schemas live in `workers/application/optional-migrations/{support-intake,native-support-case}/0001.sql`.

1. Prepare an isolated test using an explicit fictional mapping and preauthorized case. Verify one intake receipt maps to exactly one scoped case with a separate read grant. Replaying the receipt must preserve attribution.
2. Reject missing mappings, different requesters, stale grants and conflicting payloads. Never derive operator authority from a submitted site or Studio reference. A custom-build inquiry grants no refund, payment or deadline authority.
3. Require reviewed routing rules and REQ-026 authorization before runtime wiring. Do not modify the shared application router, operators, migrations or Dot work in this pass.

On the updated main archive, Phase 0 passed 12 Python and 119 Node tests. The following focused command passed 20 tests, zero skipped. This covers the separate components and inventory. The joined case workflow above remains proposed.

```bash
node --test tests/{support-intake-concurrency.workerd,native-support-case.workerd,project-support-routing,dot-template-capability-inventory}.test.mjs
```

### Reproduce the dispatch check

From this folder with the pinned main commit available locally, run `python3 check-dispatch.py | diff -u dispatch-review.csv -`. The checker reads Git objects and the frozen list of 27 other open PRs in [reviewed-pr-paths.json](reviewed-pr-paths.json). It uses source path intersections and a separately curated list of related follow-ups. It retains earlier reservations even after evidence merges. It does not check live PRs. Refresh issue #111, main and active heads before any write. An empty overlap column is not permission to edit. Negative checks rejected duplicate IDs, changed assignees, a missing review row and an out-of-order dependency. A synthetic PR touching support intake correctly moved REQ-061 to coordination.

## Original Wave 2 snapshot · fbad1ae

**Dispatch the local support, access, media, recovery and hosting fixtures in [P0 order](p0-dependency-order.md).** The first integration dependencies remain personal identity, catalogue and versioned manifests. No release decision is implied.

## Verified baseline

GitHub main and fetched origin/main agreed at `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. The isolated branch is `agent1/engineering-readiness-wave2`. Reviewed the control book, handoff, owner supplement, decision register and log, tickets, readiness scorecard, execution and work records, [issue #111](https://github.com/Spidy092/shubhavele/issues/111) and 25 comments, 141 remote heads and 14 open PRs before this submission. PR status is a snapshot. Refresh before assigning paths.

[Current state](all-171-current-state.csv) joins 171 unique IDs. 153 remain recorded Partial and 18 Pending. All 171 have acceptance open. Execution remains 8 Passed and 121 Not run. [Historical wave 1 evidence](https://github.com/Spidy092/shubhavele/tree/dd6625bbd686b9cab04b9d9df50e73048daec94d/docs/agents/agent-1/reconciliation-20261225/) was retrieved by immutable commit from the prior branch. The current-state CSV preserves the earlier disposition, gap and verification context for the 115 audited IDs at b98f55c. The 56 others received a ticket, source and evidence review. No old branch was merged. Only the five merge slices below received focused runtime retests here. Carry-forward observations are bounded by the earlier evidence and do not establish production behavior.

| Register state | IDs | Local / fixture only / coordinate |
|---|---:|---|
| Blocked | 55 | 17 / 12 / 26 |
| In progress | 23 | 5 / 0 / 18 |
| Awaiting review | 60 | 23 / 10 / 27 |
| Awaiting integration | 11 | 7 / 0 / 4 |
| Ready | 20 | 3 / 0 / 17 |
| Explicitly deferred | 2 | 0 / 2 / 0 |

**55 local candidates, 24 guardrail or fixture tasks and 92 coordination items.** [The queue](actionable-engineering-queue.csv) specifies a local step for each. Local candidates have no identified separate reservation for the proposed narrow work. The existing assignee remains responsible. A file overlap triggers coordination even if the same requirement has an independent test slice. No new assignment authorizes production work. All tests in the queue are proposed unless separately evidenced.

## Owner reconciliation

[Ten decisions](owner-decision-reconciliation.csv) each have one primary classification for the next step. The classification applies to that slice only.

- A · Already decided — REQ-074 support and custom-build contact. A paid concierge package still needs explicit selection.
- B · Engineering preparation — REQ-081 reversible read-only contract testing. This is a recommended engineering responsibility, without an owner-selected planning segment or delegated authority to select one.
- C · Configurable — REQ-041 quote disclosure and REQ-123 allowance simulation. Keep actual rates, taxes, allocation and expiry unset.
- D · Provider dependency — REQ-082 external processing. Local suggestion review and rejection need no provider.
- E · Restricted activation — REQ-073 messaging, 079 tracking and 080 attendee payments. D07 approves default-off RSVP and guest management only.
- F · Specific owner choices — REQ-048 refund authority and site effects, REQ-076 guest contribution format and moderation authority. These choices constrain real workflows. The inert dispute model and private moderation tests can proceed now.

D06 and D07 remain approved for development under the corrections to #94. Keep D10 service-specific retention unset until supplied. Preserve D11 separate retail settlement, D17 independent preview and seat limits, D19 verified trial limits, D20 physical tests, D21 biometric hold and D22 explicit overage approval. D23 delegates measurement. No commitment to an SLA, charge or live operation.

## Five merged changes verified on the combined tree

| Merge | Register impact | Local result and remaining boundary |
|---|---|---|
| #112 · 1e0edf6 | REQ-064, DEV-29 | 5 passed. Cross-product binding and group reuse fail closed. Actual restore drill still needed. |
| #113 · 5109f06 | REQ-061, 113 and related 074 | 4 passed. Replay conflicts and competing transitions preserve atomic audit history. Intake alone grants no commercial authority. |
| #114 · e2713bb | DEV-10, 12, 13 and REQ-036, 097, 109 | 4 passed. Capacity remains reserved until private object absence is confirmed. Separate album and approval journeys remain open. |
| #115 · c69e033 | DEV-09 | 1 Chromium test passed. The external deposit reference survives lost acknowledgement. No payment collection or general availability scheduling was verified. |
| #116 · fbad1ae | REQ-057 and adjacent 087, 105 | 6 passed. Term-scoped reminder intents and clock boundaries work locally. No delivery channel, actual schedule or charge was activated. |

## Register guidance

[Proposed corrections](proposed-register-corrections.csv) contain one row per ID for controlled comparison. Retain delivery and formal acceptance pending review. The seven historical Pending → Partial candidates remain REQ-069, REQ-070, REQ-071, REQ-072, REQ-085, REQ-105, REQ-124. Review separately from new merges. Do not bulk-apply.

The 11 partly superseded descriptions are REQ-025, REQ-041, REQ-042, REQ-043, REQ-051, REQ-091, REQ-118, DEV-27, REQ-085, REQ-063, LIVE-03. For REQ-025, 041–043, 051, 091, 118 and DEV-27 remove the assumption that a TEST host or staging setup must precede local work. Preserve provider verification, separate credentials, payment sandbox controls and physical evidence where required. For 085 use #47's optional controlled delivery as the starting point. For 063 measure before proposing targets. For LIVE-03 extend the immutable sink fixture. Other blocked rows retain a material gap. No new staging domains. The 60 former waits remain engineering review. REQ-122 can rehearse D15 consent withdrawal, while REQ-125 storefront checkout stays undecided and disabled.

## Ownership

SW-G owns a preview-only adapter and proposal, never the shared router. H owns booking recovery. I's hosted album candidate is held and its separate UI contrast work remains reserved. J owns trial and pricing validation, K mobile navigation, L publication recovery. SYS-A owns locale work, B customer shell and application router, C editor and Save-Date, D handover, E event workspace and F the capability inventory. Do not recreate #122. Agent 2 retains printable and #21/#23/#90 integration. Agent 3 retains RSVP and QA. #103 and #109 overlap. Require independent integration review. No candidate below is counted as a merge.

| PR | Head prefix | Base | Scope |
|---|---|---|---|
| [#124](https://github.com/Spidy092/shubhavele/pull/124) | 92628ff4d55c | main | UX-01: retain keyboard focus in the Studio event workspace |
| [#123](https://github.com/Spidy092/shubhavele/pull/123) | 813ad692db7c | main | Fix Naadu local draft discard Web Lock race |
| [#122](https://github.com/Spidy092/shubhavele/pull/122) | c0d70b4f6a08 | main | REQ-034/020: four-design invitation field capability crosswalk |
| [#121](https://github.com/Spidy092/shubhavele/pull/121) | 4263c80a1c5e | main | Fix retired-design create-intent recovery after merged #82 |
| [#120](https://github.com/Spidy092/shubhavele/pull/120) | 58c542914e39 | main | D13: Record exact in-review customer changes requests |
| [#119](https://github.com/Spidy092/shubhavele/pull/119) | f3eb15a8a0a5 | main | CU-04: preserve actionable Save the Date sample validation and focus |
| [#118](https://github.com/Spidy092/shubhavele/pull/118) | 8db475a18a39 | main | REQ-062: persistent carousel pause and visible reduced-motion focus |
| [#117](https://github.com/Spidy092/shubhavele/pull/117) | 0381c8fe7ce1 | main | D03: repair locale casing, duplicate settings and fallback metadata |
| [#110](https://github.com/Spidy092/shubhavele/pull/110) | b2d5b9ecb57f | main | Reconcile Agent 3 QA evidence, 37 pending D18 records and live defect retests against b98f55c |
| [#109](https://github.com/Spidy092/shubhavele/pull/109) | 3466fb06d3d5 | main | PR #103 corrections: auth-before-replay, trusted privacy-operator scope, max-version 50 revocation and D06/D22 hardening |
| [#103](https://github.com/Spidy092/shubhavele/pull/103) | bbdd0d1e9576 | main | D07/D10 tombstone-gated RSVP erasure, D06 hostname resolver and D22 overage approval |
| [#90](https://github.com/Spidy092/shubhavele/pull/90) | 8ef54b30bf5f | review/printable-protected-worker-20261224 | Optional normal printable owner account entry — no public art or release |
| [#23](https://github.com/Spidy092/shubhavele/pull/23) | d08ceaf362a9 | main | Protect Google sign-in for the existing verified owner during pilot |
| [#21](https://github.com/Spidy092/shubhavele/pull/21) | 8af0534aa0c6 | main | Add deterministic Free-plan founder Studio deployment config and runbook |

## Reproduction and limits

In a temporary archive of the verified SHA, used locked root dependencies and installed the separate Studio lockfile after the first run lacked qrcode-generator. The failed setup run is superseded by the clean rerun. Node 24 and system Chromium, synthetic fixtures only.

```bash
npm ci --prefix studio-source/service --no-audit --no-fund
export PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium
bash scripts/ph0/run.sh
node --test --test-concurrency=2 scripts/ph0/restore-isolation.test.mjs tests/{support-intake-concurrency.workerd,hosting-lifecycle,hosting-reminders.workerd}.test.mjs studio-source/service/tests/{proof-reservation-cleanup.workerd.test.mjs,booking-deposit-receipt.browser.cjs}
npm run build
npm run check
```

Phase 0 structural checks, 12 Python and 119 Node tests passed. Focused merge suite 20 passed, zero skipped. Build emitted 43 pages. Type check failed with one TS2345 at src/printable/normal/AccountEntry.astro line 21, missing brandUrl. Leave the fix with Agent 2. No full browser matrix, hosted, hardware, biometric or live financial checks. The CSV checks cover unique IDs, group counts, valid paths, predecessor resolution and ordering, and the ten decision IDs against wave 1. No shared register, workflow, application, Dot evidence or production changes. Roll back by dropping this documentation-only branch.
