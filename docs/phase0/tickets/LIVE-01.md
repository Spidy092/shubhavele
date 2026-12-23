# LIVE-01 · Live Photos

**Baseline** Pending · **Priority** Pilot gate · **Audience** Studio  
**Start** 6 · **Earliest acceptance** 6 · **Wave** 1 · **Order** 121

## Outcome

Event setup

## Evidence to inspect first

No event device pairing or single-event authorization. Studio roles alone are insufficient.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-127;REQ-094
- Decision references · D16

## Acceptance

Create two studios with identical event names. Pair a device once and block all actions against the other event.

See linked field cases

Scenario references · LP-01, LP-02, LP-03. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
