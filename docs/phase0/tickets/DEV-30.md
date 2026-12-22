# DEV-30 · Platform engineering

**Baseline** Pending · **Priority** Future · **Audience** Both  
**Start** 9 · **Earliest acceptance** 9 · **Wave** 2 · **Order** 162

## Outcome

Provider portability — Keep data, job, identity, media, search and payment interfaces portable to AWS.

## Evidence to inspect first

No storage, search and job adapter parity or rollback exercise.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-14;REQ-064
- Decision references · D08

## Acceptance

Rehearse restore and rollback with synthetic data, parity of access decisions and hashes. Keep R2 independently replaceable.

Record evidence and reviewer

Scenario references · LP-59. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
