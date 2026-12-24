# Shubhavele | Engineering control book

**22 December 2026 · Phase 0 handoff · Local review candidate**

Start with [the evidence boundary](00-reconciliation.md). Use [the agent protocol](01-agents.md) for assignments. A project ticket authorizes only its documented scope. This package neither approves new commercial terms nor enables production services.

| Need | Start here |
|---|---|
| Intent and scope | [PRD v3](baseline/PRD-v3.md), [architecture](baseline/Architecture-v3.md), [backlog](baseline/Backlog-v3.csv) |
| Observed implementation | [Item audit](baseline/171-Audit.csv), [source reconciliation](00-reconciliation.md), [hash inventory](evidence/source-hashes.csv), [branch deltas](evidence/branches.json) |
| Agent controls | [Working rules](01-agents.md), [earlier research](baseline/AI-Development-Guide.md), [setup](02-environment.md), [document map](registers/coverage.csv) |
| Task allocation | [Order, owners and evidence](registers/work.csv), [phases](registers/phases.csv), [first tickets](03-first-sprint.md), [all issue briefs](tickets/) |
| Scope decisions | [Product rules](04-decisions.md), [23 decisions](registers/decisions.csv), [12 earlier policy records](registers/legacy-policy.csv) |
| Contracts | [Data and access](05-data.md), [API and jobs](06-interfaces.md), [state transitions](07-states.md), [permissions](contracts/role-policy.csv) |
| Supplemental owner requirements | [Professional UI/UX release gate (UX-01)](requirements/professional-ui-ux-v1.md), [editable price catalogue](requirements/editable-price-catalogue-v1.md), [marketing attribution](requirements/marketing-attribution-v1.md) |
| Build each surface | [UX and design](08-experience.md), [creative products](09-creative.md), [camera and AI](10-photography.md), [commercial operations](11-commerce.md) |
| Release gates | [Privacy and threats](12-security.md), [QA](13-qa.md), [operations](14-operations.md), [studio and guest help](15-support.md), [readiness](16-readiness.md) |

## Reading order and conflicts

1. Follow applicable owner instructions and approved decisions. The main AGENTS.md rules still apply. Any conflict that would expand access, material spend or public availability must be documented before the dependent action.
2. PRD A–F and the v3 architecture govern newer product direction. Use inherited sections for detail. The approved backlog ID is the unit of traceability. The prior audit is evidence at a point in time.
3. Source and migrations describe current behavior. Draft contracts and recommended defaults are design proposals. Record decisions in the log rather than converting examples to commercial policy.
4. Keep the baseline immutable. For later scope changes, add a revision, update the affected tickets and test cases, and record the supersession. The work register is the mutable index. A missing test result is never a pass.
