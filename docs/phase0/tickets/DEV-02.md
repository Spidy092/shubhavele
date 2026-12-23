# DEV-02 · Customer and publishing

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 2 · **Earliest acceptance** 3 · **Wave** 2 · **Order** 48

## Outcome

Share policy — Make account credits, duration, audience size, owner inclusion, scope, watermark and replenishment configurable independently.

## Evidence to inspect first

Fixed shared slots, recipient controls and hour expiry. Add policy UI, versioning, overrides and concurrency evidence.

- Main · workers/application/index.mjs
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-023
- Decision references · D17

## Acceptance

Test parallel last-credit requests, repeat keys, revoked links, frozen media and exact expiry. One account across two projects spends no more than configured.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
