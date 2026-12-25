# Wave 4 G · D09 support intake receipt chronology

25 December 2026 UTC. Verified source base `eb31d6998eeb2652622494329ec813f5034c5e8b`; [D09](../owner-2026-12-25.md#d09), [REQ-061](../tickets/REQ-061.md), [REQ-113](../tickets/REQ-113.md), UX-01.D truthful recovery. [Exact reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8063511701). Existing merged #113 intake is a local source helper with optional schema; it is not the distinct assigned native operator case service and no customer route was established. All 25 current open PR file lists checked, no matching paths.

## Measured defect and correction

The existing schema and append-only ordered lifecycle record `created_at`, `updated_at`, and `closed_at`. A negative supplied receipt time returned 201; a closure time 2999 before the submission timestamp 3000 returned 200 with contradictory timestamps. Native exact-base red: 0/2 pass, 2 fail, 0 skipped (10.53s). No new response-time policy or SLA is inferred.

Validate representable nonnegative integer receipt times before persistence; preserve equal-millisecond transitions and exact existing state-ordering. Reject backdated transitions with existing guarded 409 without any transition event or state change; the native D1 event reservation also checks current updated timestamp. Project malformed stored chronology as unavailable (503) instead of emitting contradictory receipt; no silent repair. All four existing routing categories, exact same-key replay of the current receipt, no charge/deadline promises, and allowed state transitions remain unchanged. No new authority, identity, actor permission, case scope, routing decision, quota, contact channel, retention or provider operation; a future trusted route remains a separate dependency.

## Local verification

Node 24.24.0, pinned Miniflare 5.20261210.0 via previously verified exact root lock subset, unchanged optional SQL schema, disposable fictional D1. Exact test/source blobs:
- source `90a1fdba126b476623fc39d1b7c640025b1cb0fd`
- new test `6f1c297790a71ca919c0f165fb4d7e147fe2c273`

```sh
node --check workers/application/support-intake.mjs
node --check tests/support-intake-receipt-status.workerd.test.mjs
node --test --test-concurrency=1 tests/support-intake-receipt-status.workerd.test.mjs tests/support-intake-concurrency.workerd.test.mjs
```

Both syntax checks pass; **8/8 pass, 0 fail, 0 skipped (31.12s)**. Four new groups: malformed clock denial before persistence; backdated closure/transition and equal timestamp success, unchanged receipt/audit and canonical latest replay; existing four approved category mappings and no-charge/no-deadline flags; corrupt historical time returns unavailable without repair. Four original #113 concurrent replay/conflict/transition/rollback groups also pass unchanged.

Direct helper entry native only. No mounted app or browser support UI, real account, production behavior, authority or full-build acceptance asserted. The current full build receipt is controller-owned; this candidate did not run a duplicate full build. Withhold or revert only these three files; no migration, live configuration or provider change. Independent exact-head review required before merge.
