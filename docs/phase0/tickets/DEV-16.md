# DEV-16 · Live Photos

**Baseline** Partial · **Priority** Proposed · **Audience** Studio  
**Start** 6 · **Earliest acceptance** 6 · **Wave** 3 · **Order** 128

## Outcome

Source controls — Enable multiple cameras, secure gateway, USB, watched folder, SD card, manual and optional mobile upload independently.

## Evidence to inspect first

Folder and manual browser intake only. Implement independently selectable connected camera sources and recovery.

- Main · No direct evidence mapped
- Studio archive · gallery/index.mjs | gallery/model.mjs
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · LIVE-01;LIVE-02
- Decision references · D20

## Acceptance

Mix sources in a single event. Deny stale credentials and unsupported camera modes. Preserve working sources when one fails.

Record evidence and reviewer

Scenario references · LP-01, LP-02, LP-03, LP-04, LP-05, LP-06, LP-09, LP-10, LP-11, LP-12, LP-13, LP-14, LP-15, LP-16. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
