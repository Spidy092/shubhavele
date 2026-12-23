# DEV-09 · Studio operations

**Baseline** Partial · **Priority** Proposed · **Audience** Studio  
**Start** 3 · **Earliest acceptance** 3 · **Wave** 1 · **Order** 45

## Outcome

Client booking — Record inquiry, booking, dates, locations, assigned staff, deposits as external references, reschedule, cancellation and delivery.

## Evidence to inspect first

Client and project forms exist. Build booking conflicts, deposits, cancellation and reschedule controls.

- Main · No direct evidence mapped
- Studio archive · web/app.js | web/store.js
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-092
- Decision references · D19

## Acceptance

Show conflicts across functions. Reschedule without changing ownership or automatically buying infrastructure. Cancellation preserves audit and agreed terms.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
