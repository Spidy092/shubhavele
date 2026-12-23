# DEV-21 · Live Photos

**Baseline** Pending · **Priority** Proposed · **Audience** Studio  
**Start** 7 · **Earliest acceptance** 7 · **Wave** 3 · **Order** 142

## Outcome

Complete results — Retrieve permitted matches beyond a single vector result limit and handle late arrivals.

## Evidence to inspect first

No event partition search, late arrival handling or completeness benchmark.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-09;LIVE-11
- Decision references · D21

## Acceptance

Compare a labeled set over 100 photos and frequent subjects against exhaustive ground truth. Never call a truncated result complete.

Record evidence and reviewer

Scenario references · LP-39, LP-40, LP-41, LP-42, LP-43. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
