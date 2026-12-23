# LIVE-08 · Live Photos

**Baseline** Pending · **Priority** Pilot gate · **Audience** Studio  
**Start** 7 · **Earliest acceptance** 7 · **Wave** 1 · **Order** 135

## Outcome

Local matching

## Evidence to inspect first

No local event face processor, approved index or query cleanup.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-03;LIVE-07
- Decision references · D21

## Acceptance

Run a studio-side search on approved images only. Delete temporary selfie after processing. Return candidate IDs only to the server. Test service offline.

See linked field cases

Scenario references · LP-26, LP-27, LP-28, LP-29, LP-30, LP-31, LP-32. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
