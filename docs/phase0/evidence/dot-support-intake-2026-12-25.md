# D09 support intake replay and transition integrity — local developer evidence

25 December 2026 UTC · source-only candidate · verified base `b98f55c901ab30599a2a3f4b06324dca464b2d53`.

**Scope:** [D09](../owner-2026-12-25.md#d09), [REQ-061](../tickets/REQ-061.md) and [REQ-113](../tickets/REQ-113.md), narrow support-request contract from merged #101. [Coordination reservation #111](https://github.com/Spidy092/shubhavele/issues/111). No new customer or operator routes, shared router/config/register changes, provider actions, operator grants, migrations or production deployment. Intake is distinct from existing assigned native operator cases and does not authorize a charge, deadline, customer impersonation, or underlying remediation.

## Reproduced defects and correction

| Observed against unmodified source | Narrow candidate |
| --- | --- |
| Same requester/key with different category returned 200 and replayed the previous receipt. | Exact canonical category, queue, subject, message and related references must match to replay; mismatch yields nondisclosing 409. |
| Simultaneous identical keys hit the composite UNIQUE constraint and one call threw. | Atomic conditional insert + audit only the inserted receipt + read canonical stored receipt in one D1 batch. |
| Competing transitions both wrote history: 3 events (initial + 2) although only one state change won. | Exact predecessor state gates the transition event; mutation requires that event within the same D1 transaction. Only one event and one state change win. |
| Audit insert and state-write failure rollback (already working in the old implementation). | Preserve rollback and append-only history. |

The four D09 routing categories remain unchanged. Invalid non-string IDs and inherited-object category keys fail closed, and related references must be opaque ID strings or null. These validations do **not** establish resource authorization. A future mounted route must derive identity, project and Studio scopes from verified server authority; no caller-supplied actor/grant may be trusted. Existing private retention/deletion and operational policy remain separate gates. No intentionally unauthorized request is made against live services.

## Exact checks

- Node `v24.24.0`; project-pinned Miniflare `5.20261210.0`; real Workerd D1, disposable fictional database and existing optional support-intake schema from the pinned base.
- Command: `node --test tests/support-intake-concurrency.workerd.test.mjs`.
- Baseline red: **1/4 pass, 3 fail, 0 skipped** (24.81 s). Failures were silent mismatched replay, composite-UNIQUE race and excess audit event.
- Candidate green: **4/4 pass, 0 fail, 0 skipped** (11.41 s). Covers exact replay, changed category/subject/message/references, independent requester keys, cross-requester lookup denial, invalid identifiers/categories, concurrent same/different payloads, competing transition predecessor, closure, append-only event history, and atomic rollback on forced audit/state failures.
- `node --check` passed both source and test files.
- Exact candidate blobs tested: source `126dacb2aa99b63b256060c7d42892451b715ed8`; test `37bc484beee715b4555d1e49a954d878a8c5e6e2`.

Only these direct module tests were run. Existing batch-4 adjacency suite, full project checks, browser journeys, authenticated route/tenant grant enforcement and hosted acceptance were **not run**; isolated write scope did not permit staging adjacent Studio files. No whole-project acceptance status changes or independent reviewer acceptance asserted.

## Review and integration

Review the two scoped files against latest main, rerun focused and original batch-4 suites in a clean full checkout, and verify authorized entry points and scope provenance before mounting. Keep the optional migrations and feature off in production. Roll back by withholding this candidate; no schema or provider changes are required for this source-only patch.
