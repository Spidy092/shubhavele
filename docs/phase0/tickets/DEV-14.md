# DEV-14 · Studio operations

**Baseline** Partial · **Priority** Proposed · **Audience** Studio  
**Start** 5 · **Earliest acceptance** 5 · **Wave** 1 · **Order** 115

## Outcome

Album delivery — Deliver a private book viewer with smooth page turns, fullscreen, touch, keyboard, reduced motion, passwords, download settings and optional client edits.

## Evidence to inspect first

Portable review and PDF code. Add protected hosted page-turn viewer, edits and revocation.

- Main · No direct evidence mapped
- Studio archive · album/model.mjs | album/index.js | album/portable.mjs | album/pdf.mjs
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-101;REQ-059
- Decision references · D13

## Acceptance

Test restricted guest, reviewer and editor, static fallback, revoked share and permitted PDF or portable export on a second device.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
