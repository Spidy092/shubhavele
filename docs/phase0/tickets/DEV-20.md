# DEV-20 · Live Photos

**Baseline** Pending · **Priority** Proposed · **Audience** Studio  
**Start** 6 · **Earliest acceptance** 6 · **Wave** 4 · **Order** 131

## Outcome

Durable ledger — Reconcile source manifests, gateway receipts, R2 versions, processing, vector visibility and release independently.

## Evidence to inspect first

Publication jobs are unrelated. Build per-source photo receipt and exception ledger.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-03;LIVE-13
- Decision references · D20

## Acceptance

Recover after queue expiry, stale notifications and replay. Require evidence for all expected files or label total unknown.

Record evidence and reviewer

Scenario references · LP-17, LP-18, LP-19, LP-22, LP-23, LP-24, LP-25, LP-33, LP-34, LP-56, LP-57, LP-58. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
