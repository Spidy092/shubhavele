# DEV-27 · Platform engineering

**Baseline** Pending · **Priority** Proposed · **Audience** Both  
**Start** 0 · **Earliest acceptance** 4 · **Wave** 11 · **Order** 108

## Outcome

Repository integration — Compare pilot deltas and independent studio archive with pinned main. Isolate owner restrictions, integrate fixes and preserve test-only checkout.

## Evidence to inspect first

Pilot deltas and studio archive remain separate. Reconcile pinned branches and prove restricted rollout.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-090;REQ-127
- Decision references · D18

## Acceptance

Prove no owner bypass, loss of catalogue entries or production activation. Identify release hash and retain rollback artifacts.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
