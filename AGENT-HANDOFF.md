# Shubhavele engineering handover | 25 December 2026 IST

Resume without the previous chat. Snapshot of [main 37c710e50f](https://github.com/Spidy092/shubhavele/tree/37c710e50f64b8fa36dee9743ac156d988930883) and open PRs at collection time. Refresh remote state first. This handoff records decisions and evidence. It grants no new credentials, spend or release permissions.

## Update after snapshot — read first

Start with the [Agent 4 continuity update](docs/agents/agent-4/continuity-2026-12-25.md) for the latest verified production versions, backups, rollback, branch inventory and local-source archive. PRs #98 and #93 merged. The 60 former owner-wait tickets are now in engineering review. PRs #95, #97, #99 and #101 are merged source-only. The older snapshots below are historical.

[PR #100](https://github.com/Spidy092/shubhavele/pull/100) merged at 6c2f885372a7c909c21d953a45b9b50e9329bcbe while this handover was being written. **Both approvals are on main.** All 16 directions cover 139 requirements. Main deliberately retains 60 owner-wait rows for individual review. Treat #98 as a proposed triage diff only. Do not duplicate approval log entries or bulk-replace main with that branch. Preserve #100 preflight guidance and #93 evidence. Review each row against the actual remaining dependency and update the queue with evidence.
[PR #101](https://github.com/Spidy092/shubhavele/pull/101) opened for D09 support, D13 handover, D15 branding and D17/D19 Studio trials at 665c32cafc660087c5e190b71945a361d142e5c8. Check before implementing overlapping work.

## First session

1. Read [AGENTS.md](AGENTS.md), [engineering map](docs/phase0/README.md), [agent protocol](docs/phase0/01-agents.md), [status history](docs/PROJECT-STATUS.md) and the assigned ticket. Preserve uncommitted work. Run in a clean authorized checkout. Use a separate worktree per agent.
2. Check git status, fetch remote refs and compare the live PR heads, base and file diffs. Check automatic Pages and Worker deployment triggers before pushing. Never force push, delete another agent's work or merge all historical branches.
3. Use #100 as the decision baseline. [#94](https://github.com/Spidy092/shubhavele/pull/94) merged a revision that omitted D06 and D07. The owner explicitly approved BOTH recommendations. [#98](https://github.com/Spidy092/shubhavele/pull/98) restores them and requeues 60 rows for review. Its contracts check passed at snapshot. Check current merge status before editing. Retain #93 evidence updates by requirement ID, not CSV line number. Verify all fields survive either merge order.
4. Review the PR inventory below before writing code. Do not duplicate an existing change. Freeze an exact integrated revision for QA. Never infer deployed behavior from a branch name, receipt date, build, or a successful HTTP response alone.
5. After every batch push the scoped branch, record SHA, PR, remaining blockers, exact test results and next action. Check remote SHA matches local HEAD. Never rely on a /tmp file or chat-only handoff. If an agent runs out of tokens, transfer ownership explicitly. Never wait on an inactive agent when independent work is available.

```sh
git status --short --branch
git fetch origin --prune
git rev-parse origin/main
git log -8 --oneline origin/main
git branch -r --no-merged origin/main
gh pr list --state open --limit 100
gh pr view 98 --json state,headRefOid,baseRefName,mergeable,statusCheckRollup
```

Use the GitHub connector if gh is unavailable. Keep private media, credentials, verification links, inbox contents, personal identity, MFA seeds, raw backups and secrets out of Git, chat and logs. Reauthorize the repository and provider accounts through their own sign-in flows when changing subscriptions or machines. A Git clone does not restore Cloudflare data, secret values, account grants or unsaved local work.

## Ownership and immediate work

- Agent 3 handles application code, Customer, native Super Admin, Studio and regression coverage. Agents 1 and 2 paused due to token limits. Use [Studio handover](studio-source/agent-2/HANDOVER.md), [queue](studio-source/agent-2/queue.csv), [QA history](docs/agents/agent-3/status.md) and [defects](docs/agents/agent-3/defects.csv). Old assignments and six-agent counts are historical. Independently review changes authored by Agent 4.
- Agent 4 handles integration, main, provider inventory, route and binding verification, migrations, recovery and live releases. [Earlier checkpoint](docs/agents/agent-4/status.md) predates later receipts. Independently review Agent 3 changes. Never self-certify independent acceptance. If working solo, record developer verification and leave independent review outstanding.
- First check the live role boundaries below, then clear open PR dependencies and remaining release defects. Check the previously reported public /research/competitors/ exposure and unknown-path status again. Confirm template assets, public navigation, invitation links and protected API responses after frontend changes.
- Application queue: finish protected operator enrollment and grant verification with an authorized person, then scope-specific dashboard and Studio management workflows. Verify real owner Studio access and isolation separately from evaluation. Complete customer editor to publication, Studio bookings to approval, media delivery and operational recovery in dependency order. Preserve the working customer path throughout.

## Source of truth and progress

[Backlog](docs/phase0/baseline/Backlog-v3.csv) · [work queue](docs/phase0/registers/work.csv) · [scenarios](docs/phase0/registers/scenarios.csv) · [execution](docs/phase0/registers/execution.csv) · [decision register](docs/phase0/registers/decisions.csv) · [decision log](docs/phase0/registers/decisions-log.csv) · [implementation map](docs/phase0/owner-2026-12-25.md)

At the pinned main revision: 171 original requirements, 153 locally partial, 18 pending, all 171 acceptance open. 8 of 129 scenarios recorded passed, 121 not run. The older audit columns (3 completed, 94 partial, 74 pending) describe a different assessment. No defensible whole-project completion percentage. Recalculate from fresh registers and evidence.

Main delivery snapshot: 55 blocked, 60 awaiting owner decision, 23 in progress, 11 awaiting integration, 20 ready, 2 deferred. #98 proposes replacing the 60 owner waits with 60 prerequisite reviews, not closing them. The 16 directions touch 139 unique requirements, not 139 accepted features. For each affected row inspect predecessors, evidence, current code, acceptance scenarios, exact missing inputs and release gates. Preserve implementation and acceptance fields until supported by evidence. If a new owner choice is necessary, ask only the specific question and state its consequence.

## Owner-approved direction

India first, international later. Personal celebrations including weddings, birthdays, housewarmings and baby showers. Separate self-serve customer and team-provisioned Studio experiences. Studios bill their clients at launch. Keep platform and client ledgers distinct. Include invitations in both the celebration site and Studio dashboard. Cloudflare first, R2 primary, AWS later. Language request belongs to D03, not D02.

- **D03** Launch in English, Kannada and Hindi. Additional languages must be configurable.
- **D04** Super Admin configures individual invitation prices and Studio subscriptions. Final prices pending.
- **D05** Hosting duration is configurable. Send renewal reminders and provide a 15-day grace period after expiry.
- **D06** Customer custom domains are an optional premium feature configured by Super Admin.
- **D07** Invitation owners can enable or disable RSVP and guest management per invitation. Default off, including existing invitations.
- **D09** Offer self-service, Studio assistance, platform technical support and a contact path for custom builds.
- **D10** Configure retention per service with private storage, explicit consent, expiry notices and documented deletion.
- **D13** Studio creates, designated customer reviews and approves, Studio delivers. Record approval history. Allow additional changes or help via support requests.
- **D15** Offer optional Studio white-label branding and portfolio features.
- **D17** Keep three shared previews per customer separate from plan-configured Studio seats.
- **D18** Audit every existing design and use competitor references for working templates. Support printable exports where implemented.
- **D19** Allow verified Studio trial requests with limited duration and storage. Team approval is required for production Studio access.
- **D20** Support laptop-assisted and laptop-free ingestion. Publish compatibility only after hardware verification.
- **D21** Keep real biometric processing disabled pending privacy, licensing, accuracy and consent reviews.
- **D22** Configure plans and storage limits. Require explicit approval before each additional charge.
- **D23** Engineering owns performance, reliability and recovery recommendations based on measurements.

[Exact corrected mapping and template approval checklist](https://github.com/Spidy092/shubhavele/blob/87481e0ec5184ff5ac0c42eaf62b0b13deb71649/docs/phase0/owner-2026-12-25.md). Keep existing RSVP off unless explicitly enabled per invitation. No automatic campaigns, tracking, public guest lists, domain claims, new charges or DNS changes. Preserve provider URL fallback. Final prices, quotas, trial lengths, retention periods, reminder schedule and contractual service targets are not implied by configurable controls. Do not invent values. Cashfree registration and activation remain postponed. No hosted simulated payments, unverified grants, real biometric processing or new paid commitments.

## Journeys to preserve

- Customer: browse → anonymous template customization → add, reorder, hide, delete and undo sections → private save and recovery → preview → authenticate without losing draft → eligible checkout → paid hosting → stable guest URL. Duplicate custom sections and galleries with independent IDs, hidden until enabled. Three shared previews per customer, one-hour immutable snapshots. Later draft edits stay private until explicit republish. Do not bypass payment gates. Keep guest data out of public assets.
- Studio: verified trial request is distinct from paid activation. Preserve D16-A verified purchase, team-issued single-use 24-hour activation and reissue invalidation. Revoking an invitation must not expire an existing valid membership. Verify staff scopes, tenant separation, suspension, restoration, booking concurrency, cancellation history, gallery selection, private album revisions, approval and delivery. Never grant Studio or Admin merely because a customer is verified.
- Photography: laptop queue and compatible laptop-free transfer via verified device or gateway to private R2. Do not assume a camera supports direct S3 upload. Verify offline recovery, idempotency, duplicates, corruption, multiple cameras, bandwidth, retries, event isolation, QR consent, manual delivery, expiry, revocation, deletion and restore. Use synthetic fixtures only for biometric workflows.
- Design: [UX-01](docs/phase0/requirements/professional-ui-ux-v1.md), [Studio](docs/phase0/design-wireframes/studio.html), [Super Admin](docs/phase0/design-wireframes/super-admin.html). Inventory catalogue, Save the Date and print variants from source. Historical template totals differ. Preserve licensed assets, original work, accessible DOM, skip and reduced motion, mobile through desktop, fluent language review and evidence per template. Wireframes do not prove implementation.

## Dated production evidence, not a fresh provider check

The owner selected direct production at https://shubhavele.life with local tests and no new TEST or staging domains. Preserve existing URLs and historical locked configurations. No authority to reset production, accept overage billing, send external communications or enable unapproved providers is conveyed by this file.

- [Customer-only decision](https://github.com/Spidy092/shubhavele/commit/2132a23edfe1679db447f08cf2607b1db1950346#commitcomment-216980034) and [deployment](https://github.com/Spidy092/shubhavele/commit/2132a23edfe1679db447f08cf2607b1db1950346#commitcomment-216983602). Historical Worker b5e00d0a-0477-4be8-bd29-d4d3d712fdce, application migrations 0005/0006. Later session report confirmed Resend delivery, verification, password login, Secure HttpOnly session persistence, dashboard invitation API 200 and logout. Temporary credential removed. Use normal recovery. Google was off then. Check current /app/, /api/auth/capabilities and /api/auth/get-session for correct JSON and host. Never restore old locked flags from an obsolete checklist.
- [Native Admin protected release](docs/phase0/evidence/native-super-admin-stage2-live.md) and [later entry receipt](docs/phase0/evidence/2026-12-25-native-admin-entry-live.md) record /admin/ and /app/operator-mfa/ on application version 18adf445. Verify approved operator identity, MFA enrollment, dashboard.read and studio.manage separately. Do not infer an operator grant or require a paid Zero Trust signup from old pilot notes. [Dashboard UX](docs/phase0/evidence/2026-12-25-native-admin-dashboard-ux.md) is separate source evidence.
- [Private Studio owner evaluation](docs/phase0/evidence/owner-studio-evaluation-live.md) and [operations upgrade](docs/phase0/evidence/owner-studio-operations-evaluation-live.md) record version 789c4f0b and evaluation migration 0018. /desk/health and sign-in at /desk/home/ do not establish paid onboarding or authenticated booking success. Verify signed-out denial, scoped membership, revocation and private media. Treat earlier reports of 404 for all Studio paths as historical.

### Release checklist

1. Inspect actual Pages project, Worker versions, routes, custom domains, D1 IDs and migration ledgers, R2 privacy, provider limits and binding names. Separate application and Studio stores. Preserve same-origin auth and /i/* delivery. Check exact-route precedence and API content types. Confirm IDENTITY and AUTH_ORIGIN from source. Require STUDIO only when the routing design uses it. Keep DRAFTS, PROOFS and publication storage private behind authorized delivery.
2. Confirm production origin and provider callback configuration, Better Auth, Resend sender, outbox, operator authorization and secret presence without exposing values. Never enable AUTH_LOCAL_DEV or TEST_COMMERCE on hosted services. Never use a customer identity as proof of operator privilege.
3. Verify recovery point, safe local restore and migration rehearsal, backward compatibility, deployment trigger order, rollback versions and routes. Validate pinned Wrangler bundles offline. No destructive migrations, public bucket toggles, secret rotation or broad DNS edits. Preserve new writes during rollback.
4. Read package scripts and lockfiles, use pinned runtimes. Run applicable checks in isolation. Record missing prerequisites, failures and skips. Do not weaken tests. Inspect Studio package and service tests separately.
   
```sh
npm ci
bash scripts/ph0/run.sh
npm run check
npm run build
npm run test:customer
npm run test:customer:browser
npm test
```

5. Record reviewer decision for exact scope and SHA. Review any changed release tree again. After authorized rollout verify desktop and mobile, signed-out and approved role-specific journeys, denial across roles, refresh, logout, upload, revoked access, published links and previous customer behavior. Document UTC/IST timestamp, redacted evidence, provider versions, remaining gates and rollback. Restore known-good service if release causes regression.

## Open pull requests at snapshot

- [#99](https://github.com/Spidy092/shubhavele/pull/99) D06 custom-domains ledger and D07 RSVP summary, CSV export and owner UI — 7acf00d7459ef66e6f98fa7f621f88fe4a463656 → main
- [#98](https://github.com/Spidy092/shubhavele/pull/98) Restore approved D06 and D07 after #94 and reconcile all 60 owner-wait tickets — 87481e0ec5184ff5ac0c42eaf62b0b13deb71649 → main
- [#97](https://github.com/Spidy092/shubhavele/pull/97) D03 configurable en/kn/hi locale registry and D10 retention/tombstone engine — 126f9edbe6200e4c20b8994c1ad3464ebdc3ba28 → main
- [#95](https://github.com/Spidy092/shubhavele/pull/95) Configurable business settings ledger and D05 15-day grace period lifecycle — c0ef91e8e85efdd7ac684eaf9b32b6cc1da8dcbb → main
- [#93](https://github.com/Spidy092/shubhavele/pull/93) Refresh verified Studio, customer and Admin traceability evidence — d6eb93522404646f838d397d45f6b7f87b1b0323 → main
- [#90](https://github.com/Spidy092/shubhavele/pull/90) Optional normal printable owner account entry — no public art or release — 8ef54b30bf5f5dbedf51d252770b990e6eb72c11 → review/printable-protected-worker-20261224
- [#89](https://github.com/Spidy092/shubhavele/pull/89) Normal Studio directory: retain exact authorized selection on refresh — 92ef1a8dddd8910b35fc3b19d9e5598dbc16a92f → main
- [#82](https://github.com/Spidy092/shubhavele/pull/82) Customer invitation creation: stable owner-scoped recovery and truthful list states — ffd64ab9c0b7d5693345994f5219cc190068a125 → main
- [#47](https://github.com/Spidy092/shubhavele/pull/47) REQ-085 optional controlled invitation access boundary — 373b8c16a3665c6fc51eb7e4fbb29352d01e6cec → main
- [#23](https://github.com/Spidy092/shubhavele/pull/23) Protect Google sign-in for the existing verified owner during pilot — d08ceaf362a9d5cc478cc5ab4ecb77287a980516 → main
- [#21](https://github.com/Spidy092/shubhavele/pull/21) Add deterministic Free-plan founder Studio deployment config and runbook — 8af0534aa0c67908b0d0aa7b5c4bf4ce1de4eff1 → main

#96 closed unmerged. Inspect its diff against current workers/application/rsvp.mjs and #99 before reusing anything. Check optional migrations and integration wiring independently. #90 targets a different base. Review pilot-era #21 and #23 against the newer receipts. Do not blindly merge. Original branch tips for archaeology only:

- agent2/studio — 974bae026379ea9a0043cc4a0e8a201305083ad9
- agent3/application-completion — 854ec198aabeee106b6796bd2cda449a9f4af534
- agent3/clean-post-pr13 — 8ab3fe7ba074582ef8136323066aab0c07274dcc
- agent3/owner-decisions-batch1 — c0ef91e8e85efdd7ac684eaf9b32b6cc1da8dcbb
- agent3/owner-decisions-batch2-d03-d10 — 126f9edbe6200e4c20b8994c1ad3464ebdc3ba28
- agent3/owner-decisions-batch2-rsvp — 7266725fe1b8b4454bc1269b37ee4c838881501e
- agent3/owner-decisions-batch3-d06-d07 — 7acf00d7459ef66e6f98fa7f621f88fe4a463656
- agent3/quality-integration — 2576adb39e2e4f0f75e9f9ba85551a47803b3107
- agent4/production-integration — 2132a23edfe1679db447f08cf2607b1db1950346
- development/customer-platform — cce72017a505171bf8f444fce260b71eb5178e41
- integration/customer-studio-qa-20261224 — 0077e83eb4755e32501297bab9a292a3c6fe0c0a

## Copy into a new agent session

> Read AGENT-HANDOFF.md and AGENTS.md in Spidy092/shubhavele. Check main, open PRs and provider evidence before editing. Report which scope you own, work on the highest unblocked item, test it, push the scoped branch and provide the verified remote SHA and handover. Preserve owner approvals, existing customer authentication and restricted release gates. Never claim deployed or accepted without evidence. If blocked, document the specific missing dependency and continue independent work.
