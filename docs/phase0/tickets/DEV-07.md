# DEV-07 · Customer and publishing

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 1 · **Earliest acceptance** 2 · **Wave** 5 · **Order** 37

## Outcome

Admin controls — Provide an operator dashboard with MFA, scopes and audit for policy, templates, plans, promotions, payment, refund, support and suspension.

## Evidence to inspect first

Operator scope exists in isolated service. Build MFA admin UI, lifecycle controls and audit.

- Main · No direct evidence mapped
- Studio archive · service/worker.mjs
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-060;REQ-061
- Decision references · D10

## Acceptance

Log actor, change and effective date. Deny studio actors. Changing a plan cannot silently shorten purchased terms.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
