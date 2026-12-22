# DEV-29 · Platform engineering

**Baseline** Partial · **Priority** Proposed · **Audience** Both  
**Start** 0 · **Earliest acceptance** 8 · **Wave** 2 · **Order** 148

## Outcome

Operational isolation — Separate environments, queues, credentials, backups, costs and limits. Protect invitation traffic from photography bursts.

## Evidence to inspect first

Development bindings, recovery guidance and stale-state tests exist. Add isolated environments, restore drills and workload budgets.

- Main · docs/shubhavele-operations-runbook.md | workers/application/wrangler.toml | tests/publication.test.mjs
- Studio archive · No direct evidence mapped
- Evidence boundary · Source comparison only for acceptance. See separate tests for narrower coverage.
- Predecessors · REQ-064;REQ-065
- Decision references · D23

## Acceptance

Test restore with revocations, degraded mode, queue backlog, exhausted quotas and checkout protection. Exercise rollback.

Record evidence and reviewer

Scenario references · LP-07, LP-20, LP-21, LP-22, LP-23, LP-24, LP-25, LP-33, LP-34, LP-56, LP-57, LP-58, LP-60, LP-61, LP-62, LP-63, LP-64. AT-A through AT-F are broad gate references. Check applicability individually.

## Assignment and evidence

Read [the entry guide](../README.md) and [operating rules](../01-agents.md). Draft the allowed paths, state transitions, synthetic fixtures, denial and recovery cases and rollback before editing. Split large items into reviewable slices without closing the parent. Do not silently resolve unapproved policy. Record base and head commits, test output, exceptions and reviewer disposition in the work register. No deployment or paid operation is implied.
