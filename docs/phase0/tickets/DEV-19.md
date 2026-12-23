# DEV-19 · Live Photos

**Baseline** Pending · **Priority** Proposed · **Audience** Studio  
**Start** 7 · **Earliest acceptance** 7 · **Wave** 2 · **Order** 139

## Outcome

Processor switching — Support local, hybrid and full cloud modes, disabled AI and explicit fallback without mixing model versions.

## Evidence to inspect first

No processing mode, fencing, controlled failover or compute charging ledger.

- Main · No direct evidence mapped
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-08;LIVE-13
- Decision references · D21;D22

## Acceptance

Fence in-flight jobs, change direction twice, verify result integrity, consent and a single charge. No silent paid upgrade.

Record evidence and reviewer

Scenario references · LP-26, LP-27, LP-28, LP-29, LP-30, LP-31, LP-32. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
