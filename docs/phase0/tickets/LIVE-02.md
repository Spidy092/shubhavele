# LIVE-02 · Live Photos

**Baseline** Pending · **Priority** Pilot gate · **Audience** Studio  
**Start** 6 · **Earliest acceptance** 6 · **Wave** 2 · **Order** 124

## Outcome

Camera sync

## Evidence to inspect first

No camera connector, persistent sync queue or frame reconciliation.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-01
- Decision references · D20

## Acceptance

Record model, firmware, OS and tested connection method. Compare camera frame IDs with the local queue after burst capture, restart and card import.

See linked field cases

Scenario references · LP-04, LP-05, LP-06, LP-09, LP-10, LP-11, LP-12, LP-13, LP-14, LP-15, LP-16. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
