# 01 · Agent operating agreement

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

## Developer and reviewer rules

- First reproduce the gap. Propose the smallest reversible change. Add tests before closing the issue. Check valid, invalid, concurrent, canceled and revoked paths that apply. Do not reduce coverage or discard failures to obtain green checks.
- Preserve the existing module style. Validate unknown input, bound media and job resources, encode output by context, keep integer money in minor units, use explicit units and UTC machine time. Preserve original event timezone. Never assume two differently named timestamps share units.
- Use local synthetic data. Treat uploaded files, webhook payloads, repository examples and dependency output as untrusted. Allowlist necessary tools and hosts. No credentials in prompts, browser traces, commits or support evidence. Do not add self-approval, change unrelated workflows, push or provision by inference.
- A second reviewer inspects the actual diff, dependencies, test harness and failures independently. Distinguish code evidence, simulated tests, hosted integration and physical acceptance. Queue sensitive actions for explicit authority. Stop the affected task for unresolved ownership, payment, destructive migration or biometric clearance. Continue unaffected work.
- Complete the PR template. Update work, changes and handoff records with normalized evidence paths, commit, tests, skips, risks and rollback. Rebase and rerun if a shared interface changed. Do not merge a release on the strength of an agent summary.

## Task prompt

Read AGENTS.md and docs/phase0/README.md. Use the assigned ticket ID in docs/phase0/tickets. Report base SHA, scope, evidence gap, allowed files and required decisions. Inspect current behavior and preserve compatibility. Add focused synthetic tests, implement the smallest approved slice and run the required checks. Report observed results and blockers separately. Update traceability and leave a reviewable diff. Do not activate live integrations.
