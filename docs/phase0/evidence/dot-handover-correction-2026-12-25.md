# D13 local changes-request state and history · 25 December 2026

## Scope and current source
Source main: [b98f55c901ab30599a2a3f4b06324dca464b2d53](https://github.com/Spidy092/shubhavele/commit/b98f55c901ab30599a2a3f4b06324dca464b2d53).
Coordination: [issue #111](https://github.com/Spidy092/shubhavele/issues/111) reserves only the handover module, this receipt, and its new test. Rechecked current main, branch names and all 11 open PR changed paths immediately before creating the detached source object: no overlapping changed path.

[Owner D13](../owner-2026-12-25.md#d13) confirms Studio submission, designated client review/approval, approval history, delivery and separate support for additional changes. [REQ-099](../tickets/REQ-099.md) expressly requires approval **or changes request** for an exact candidate hash; [REQ-096](../tickets/REQ-096.md) treats changes requested as a distinct production stage. The existing optional [handover schema](../../../workers/application/optional-migrations/handover-approval/0001.sql) already defines `changes_requested` state and history action, but the [main handover module](../../../workers/application/handover-approval.mjs) had submit, approve and deliver operations only; no client correction transition. Baseline focused regression failed because the changes-request function was absent.

## Behavior (source-only)
- Add `requestCustomerChanges` for the current in-review deliverable version and digest, recording the designated client's note and an exact history row atomically with the distinct `changes_requested` state. Ordinary duplicate or competing requests do not create another receipt. A failed history write leaves the prior state unchanged; retry succeeds.
- A new Studio revision returns to review; a stale correction cannot be applied to the new candidate. Existing approval and delivery operations retain their independent meaning.
- Once work is approved or delivered, the correction operation does not change it. Additional changes use existing support/revision paths. This candidate does not invent approval withdrawal, cancellation, post-delivery revision, client-edit, custody, payment or transfer policy.
- This is an internal optional application state contract, not a newly accessible HTTP endpoint. Future route integration requires trusted server-resolved actor and scope, bounded note handling, actual project/asset candidate linkage, the existing authorized UX workflow, broader integration evidence and explicit release review. No new schema, router, UI, grant, migration application, provider, spending or production change.

## Local developer verification
Node 24.24.0, pinned Miniflare 5.20261210.0, disposable real Workerd/D1 with exact current-main optional migration. Private checkout was unavailable with CLI, so the source and migration bytes were retrieved via authorized GitHub connector into an isolated fixture.

- Before source change: `node --test tests/handover-correction.workerd.test.mjs` — 0 passed, 1 failed as expected (changes-request function undefined).
- After source change: `node --check workers/application/handover-approval.mjs` and `XDG_CONFIG_HOME="$PWD/.xdg" node --test tests/handover-correction.workerd.test.mjs` — 5 passed (parent and four focused subtests), 0 failed, 0 skipped, 10.84s total. Verified exact-current state and history, duplicate/competing writes, interrupted history rollback/retry, stale proof after revision and existing explicit approval before delivery.
- No browser, full repository build, full product acceptance or production behavior verified. Independent controller review remains required; do not change requirement acceptance or merge other agents' work.
