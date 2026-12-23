# DEV-12 · Studio operations

**Baseline** Partial · **Priority** Proposed · **Audience** Studio  
**Start** 5 · **Earliest acceptance** 5 · **Wave** 1 · **Order** 113

## Outcome

Selection handoff — Support ceremony contact sheets, zoom, comparison, favourites, suggestions, couple picks and retouching notes.

## Evidence to inspect first

Frozen selections, safe CSV and comparisons tested. Connect exports to hosted approvals and album intake.

- Main · No direct evidence mapped
- Studio archive · service/selection-handoff.mjs | service/tests/selection-handoff.test.mjs | gallery/index.mjs | gallery/model.mjs
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-099
- Decision references · D13

## Acceptance

Export approved immutable photo IDs, paths and available hashes. Resolve duplicate names, escape spreadsheet formulas and reject missing selections.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
