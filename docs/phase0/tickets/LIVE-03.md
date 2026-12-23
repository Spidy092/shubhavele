# LIVE-03 · Live Photos

**Baseline** Partial · **Priority** Pilot gate · **Audience** Studio  
**Start** 6 · **Earliest acceptance** 6 · **Wave** 2 · **Order** 125

## Outcome

Private R2 intake

## Evidence to inspect first

Private proof storage and validation exist. Add immutable staged camera intake and replay tests.

- Main · No direct evidence mapped
- Studio archive · service/review.mjs | service/desk.mjs | service/recipient.mjs | service/images.mjs
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-01;REQ-035
- Decision references · D20

## Acceptance

Reject invalid types and oversize uploads. Reuse a staging link and confirm it cannot replace an approved object. Verify checksum and object size.

See linked field cases

Scenario references · LP-17, LP-18, LP-19. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
