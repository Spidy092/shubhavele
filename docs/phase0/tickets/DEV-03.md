# DEV-03 · Customer and publishing

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 2 · **Earliest acceptance** 4 · **Wave** 11 · **Order** 107

## Outcome

Design parity — Reconcile 36-source, Naadu, 28 pilot, 29 main, seven Save the Dates, bespoke demo and Midnight Groove against stable IDs.

## Evidence to inspect first

Registry test passed for 29 entries. Requires cross-source design inventory and full visual parity.

- Main · workers/shared/invitations.mjs | workers/shared/invitation-themes.mjs | src/pages/index.astro | src/templates/shared/schema.ts | src/templates/shared/invitation-client.ts | tests/customer-invitations.test.mjs
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-004;REQ-090
- Decision references · D18

## Acceptance

Approve each distinct design across demo, editor, private preview, paid output and reduced motion. Publish a capability manifest and hold unapproved designs.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
