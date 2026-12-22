# LIVE-14 · Live Photos

**Baseline** Pending · **Priority** Future · **Audience** Studio  
**Start** 9 · **Earliest acceptance** 9 · **Wave** 1 · **Order** 152

## Outcome

AWS portability

## Evidence to inspect first

No alternate storage adapter and rollback rehearsal.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-064
- Decision references · D08

## Acceptance

Export synthetic event records and objects to a test storage adapter. Verify counts, checksums, denial rules, stable public routes and rollback.

See linked field cases

Scenario references · LP-59. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
