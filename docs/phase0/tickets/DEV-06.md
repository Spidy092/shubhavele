# DEV-06 · Customer and publishing

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 4 · **Earliest acceptance** 4 · **Wave** 10 · **Order** 100

## Outcome

Commerce cutover — Keep Cashfree test and production separate. Integrate verified email and Google with Resend delivery and recovery.

## Evidence to inspect first

Sandbox and identity paths only. Record real provider qualification and a separate production decision.

- Main · workers/application/payments.mjs | workers/application/auth.mjs | workers/application/auth-email.mjs | tests/customer-journey.workerd.mjs
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-043;REQ-053
- Decision references · D08

## Acceptance

Verify authorized sandbox checkout, signature failure, replay, wrong amount, paid but failed publication and recovery. Record separate live approval.

Record evidence and reviewer

Scenario references · No direct mapping supplied. Add a focused test against the acceptance criterion.. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
