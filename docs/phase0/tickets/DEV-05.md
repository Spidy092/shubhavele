# DEV-05 · Customer and publishing

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 2 · **Earliest acceptance** 2 · **Wave** 8 · **Order** 44

## Outcome

Event sections — Add toggleable banner, details, schedule, ticket information, performers, guests, rules, countdown, maps, multiple venues, gallery and gift links.

## Evidence to inspect first

Schedule, text and gallery blocks. Implement full optional block set and visibility tests.

- Main · workers/shared/invitations.mjs | workers/shared/invitation-themes.mjs
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-014;REQ-116
- Decision references · D02

## Acceptance

Each block preserves hidden content and disappears from guest output. Ticket display grants no checkout or attendance access.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
