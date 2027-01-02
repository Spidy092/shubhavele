# 01 · Agent operating agreement

Routine local changes follow [AGENTS.md](../../AGENTS.md). The assignment queue and independent release review below apply to coordinated integration and formal acceptance. Work can proceed without waiting for a new assignment or review of each local edit.

## Assignment

Read the root rules, phase guide, current git status and the exact ticket. Resolve dependencies via registers/work.csv. Select the first accepted predecessor chain within the intended phase. Start dates are not assigned. A phase number is not an estimate. Never overwrite another agent’s working files. Claim an isolated branch and record owner, base SHA, files, interfaces and tests before editing. Use one worktree per task. Keep schema, shared API and auth edits under one coordinating writer.

| Responsibility | Primary writable area | Independent check |
|---|---|---|
| Product / architect | decisions, briefs, contracts, mapping | Owner confirms commercial policy, release scope and exceptions |
| Identity and backend | workers/application, reviewed migrations | Verify server-side actor scope and denial tests |
| Customer and design | public/app, src/pages, src/templates | Visual reviewer verifies reference, text-only and keyboard paths |
| Studio and creative | studio-source/web, gallery, album, invites | Verify exact proof IDs and exports from separate clients |
| Photo service and capture | studio-source/service and future isolated sync adapter | Synthetic tenant, outage, quota and receipt checks |
| Payments and publishing | payment module, publication and delivery workers | Independent reviewer confirms idempotency, rights and rollback |
| ML and privacy | Proposed isolated inference adapter and model inventory | Separate approval of weights, lawful inputs and benchmark |
| QA and operations | Tests, evidence, proposed CI, runbooks | Independent rerun from reviewed commit. No release credentials in ordinary tasks. |

## Current two-agent delivery queue

The sole mutable requirement tracker is [work.csv](registers/work.csv). The original
171 IDs, baseline audit field and dependency order are fixed; the `state` field
records formal acceptance, not whether a local change exists. `delivery_state`
records the active queue; `local_implementation` distinguishes reviewed partial
work, reviewed pending work and items not yet reconciled on the current review.
Unreconciled is not a synonym for unbuilt. `evidence` points at a scoped in-repo
result and `next_action` records the next actionable test or named missing authority.
Do not update field outcomes in [execution.csv](registers/execution.csv) from a
narrow local result. Keep newly discovered work out of the 171-ID denominator
until separately traced and approved.

Agent 1 owns 112 customer and platform requirements on development/customer-platform and coordinates shared contracts. Agent 2 owns 59 Studio requirements on agent2/studio. Monitor development/studio-photography as an alternate. See docs/agents for each writer’s handover. Previous assignments and branches remain in work.csv. Run python3 scripts/ph0/progress.py to verify the exact ownership split.

The integration owner controls shared Worker/schema changes and the review branch.
Agents select the next independent eligible task instead of waiting for an entire
phase. Use verified causal evidence before fixes, and do not start real biometric
processing, hosted traffic, billable services or the public release. Formal
acceptance needs the exact revision, applicable gates and independent review.

## Developer and reviewer rules

- First reproduce the gap. Propose the smallest reversible change. Add tests before closing the issue. Check valid, invalid, concurrent, canceled and revoked paths that apply. Do not reduce coverage or discard failures to obtain green checks.
- Preserve the existing module style. Validate unknown input, bound media and job resources, encode output by context, keep integer money in minor units, use explicit units and UTC machine time. Preserve original event timezone. Never assume two differently named timestamps share units.
- Use local synthetic data. Treat uploaded files, webhook payloads, repository examples and dependency output as untrusted. Allowlist necessary tools and hosts. No credentials in prompts, browser traces, commits or support evidence. Do not add self-approval, change unrelated workflows, push or provision by inference.
- For sensitive releases and formal acceptance, a second reviewer inspects the actual diff, dependencies, test harness and failures independently. Distinguish code evidence, simulated tests, hosted integration and physical acceptance. Queue sensitive actions for explicit authority. Stop the affected task for unresolved ownership, payment, destructive migration or biometric clearance. Continue unaffected work.
- At integration, complete the PR template. Update relevant records with normalized evidence paths, commit, tests, skips, risks and rollback. Rebase and rerun if a shared interface changed. Do not merge a release on the strength of an agent summary.

## Task prompt

Implement the requested change, preserve existing behavior and verify the affected journey. State what ran, what remains blocked and which evidence is local or hosted.
