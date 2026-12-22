# LIVE-04 · Live Photos

**Baseline** Pending · **Priority** Pilot gate · **Audience** Studio  
**Start** 6 · **Earliest acceptance** 6 · **Wave** 1 · **Order** 122

## Outcome

Capacity

## Evidence to inspect first

Invitation count caps do not reserve concurrent event capacity.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-040;REQ-036
- Decision references · D22

## Acceptance

Reserve bytes before upload. Stop cloud intake on quota pressure, keep local copies and alert the studio. Test concurrent cameras.

See linked field cases

Scenario references · LP-07, LP-20, LP-21, LP-60, LP-61, LP-62, LP-63, LP-64. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
