# LIVE-10 · Live Photos

**Baseline** Pending · **Priority** Pilot gate · **Audience** Studio  
**Start** 7 · **Earliest acceptance** 7 · **Wave** 1 · **Order** 136

## Outcome

Abuse prevention

## Evidence to inspect first

No replay, repeated query and similarity abuse controls for Live Photos.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-06;LIVE-07
- Decision references · D21

## Acceptance

Test a second-hand selfie, screenshot, repeated queries and QR forwarding. Route suspicious attempts to review. Never release solely on similarity.

See linked field cases

Scenario references · LP-44, LP-45. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
