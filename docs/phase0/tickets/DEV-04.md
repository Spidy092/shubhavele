# DEV-04 · Customer and publishing

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 2 · **Earliest acceptance** 2 · **Wave** 5 · **Order** 36

## Outcome

Advanced controls — Provide undo, redo, free text and image blocks, reveal, drop, scripting presets, music, video and optional animation controls.

## Evidence to inspect first

Demo motion and editable blocks. Add undo, redo, video and selectable animation controls.

- Main · src/pages/index.astro | src/templates/shared/schema.ts | src/templates/shared/invitation-client.ts | public/app/studio.js | src/pages/app/index.astro
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-014;REQ-024
- Decision references · D03

## Acceptance

Test each supported control including keyboard alternatives, muted start, restored state and static fallback. Block raw user scripts.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
