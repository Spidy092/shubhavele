# Shubhavele engineering handover | 25 December 2026 IST

Resume without the original chat. [Source baseline](https://github.com/Spidy092/shubhavele/tree/c6976d46a3835fe546dd0a6bca7027057207be85) `c6976d46a3835fe546dd0a6bca7027057207be85`. This is a dated GitHub inventory. Refresh PRs, grants and provider state before acting. No new spending, credentials, deployment or access rights are granted here.

## Design and readiness workbench

Start at the [readiness scorecard](docs/phase0/design-readiness/10-readiness.md). It reconciles the 171-item baseline against 107 review units, including proposed capabilities and cross-cutting states, plus the separate 37-design inventory. Read it alongside the current registers. Do not treat a wireframe, task mapping or existing anchor as an approved or deployed screen.

1. [01-customer.md](docs/phase0/design-readiness/01-customer.md)
2. [02-requirements.csv](docs/phase0/design-readiness/02-requirements.csv)
3. [03-screens.csv](docs/phase0/design-readiness/03-screens.csv)
4. [04-components.md](docs/phase0/design-readiness/04-components.md)
5. [05-tokens.md](docs/phase0/design-readiness/05-tokens.md)
6. [06-journeys.md](docs/phase0/design-readiness/06-journeys.md)
7. [07-responsive.md](docs/phase0/design-readiness/07-responsive.md)
8. [08-accessibility.md](docs/phase0/design-readiness/08-accessibility.md)
9. [09-templates.md](docs/phase0/design-readiness/09-templates.md)
10. [10-readiness.md](docs/phase0/design-readiness/10-readiness.md)

Use 02 to locate affected screens and 03 to find the corresponding source or proposed boundary. Use 06–08 to collect evidence for each task. Preserve separate approval for design, implementation and release. Review requested enhancements against existing tickets before adding scope. Do not convert unset commercial or privacy settings into defaults.

## UI/UX workflow for every incoming agent

[PR #106](https://github.com/Spidy092/shubhavele/pull/106) merged at [351afaef](https://github.com/Spidy092/shubhavele/commit/351afaef061ef9bd5c6412361b050de5fc90ed95). Apply this workflow to public pages, invitations, editors, Customer, Studio, Super Admin, client proofing and guest delivery. For backend work check the visible states affected by API or permission changes. A documentation or audit assignment does not authorize a redesign.

1. Read [AGENTS.md](AGENTS.md), [DESIGN.md](DESIGN.md), [UX-01](docs/phase0/requirements/professional-ui-ux-v1.md) and the [Shubhavele design skill](.agents/skills/shubhavele-design/SKILL.md). If skills do not auto-load, open the files directly. Identify the actual role, route, task, approval and existing behavior. Preserve House Lights, original brand assets and each invitation’s identity. Obtain direction approval before implementing new visual concepts.
2. Use the [skill and workflow reference library](.agents/skills/shubhavele-design/saas-references.md) to select one primary design playbook per pass. Use [Impeccable](.agents/skills/impeccable/SKILL.md) in Operate mode for dashboards and the [auditor setup](research/skills/design-auditor-setup.md) for source and rendered checks. Keep hooks off. For separate passes choose [Frontend Design](.agents/skills/frontend-design/SKILL.md) for concepts, [Avoid AI Design](.agents/skills/avoid-ai-design/SKILL.md) for repetitive patterns or [Design Taste](.agents/skills/design-taste-frontend/SKILL.md) for an approved alternative. Use Vercel guidelines as optional code review guidance. External references are not installed dependencies.
3. Pick a reference by task from the linked library. Record the exact source, access date, observed interaction and one acceptance exercise. Preserve local design decisions and do not copy third-party artwork or code.

| Task | Reference to study | Demonstrate |
|---|---|---|
| Authentication and MFA | GOV.UK error summary and Vercel forms | Keyboard recovery without disclosing credentials |
| Editor and albums | W3C dragging alternatives | Reorder without dragging, undo and distinguish draft from published |
| Publish, plans and approval | GOV.UK check answers | Correct details before committing the right version |
| Booking calendar | W3C date picker | Resolve time-zone and conflict cases without losing context |
| Event uploads | IBM Carbon uploader | Retry one failed upload without duplicating successes |
| Photo proofing | Pixieset favorite lists | Keep selections separate from album approval |
| Directory, RSVP and admin queues | IBM Carbon tables | Preserve filtering and selection scope across navigation |
| Workspace lookup | Stripe Dashboard search and W3C combobox | Disambiguate authorized records by keyboard |
| Domains and privilege changes | W3C modal dialog | Cancel safely, return focus and verify server-side denial |

4. Follow the [SaaS review checklist](docs/phase0/requirements/saas-ui-review.md) for typography, Fontsource references and evidence. Inspect actual rendered fonts before proposing changes. Compare the existing system stack with DM Sans, Noto Sans Kannada and a Devanagari candidate for Hindi. No font switch is preapproved. Check mixed scripts, prices, dates, text scaling and fallback loading with fluent reviewers.
5. Use [Webapp Testing](.agents/skills/webapp-testing/SKILL.md) separately with repository Playwright, axe and manual WCAG checks. Test 320, 360, 390, 768 and 1440 CSS pixels, keyboard, reduced motion, loading, empty, denied, failed and retry states. Record route, commit, locale, fixture, captures, failures and retest. For authorized changes compare before and after at equal sizes and obtain independent review before expanding. Never equate automated checks with visual approval.

## Read first

Start with the [final preservation and fresh-clone recovery check](docs/agents/agent-4/final-preservation-2026-12-25.md), including the current archive locations and audited exceptions.

- [#102](https://github.com/Spidy092/shubhavele/pull/102) and [#104](https://github.com/Spidy092/shubhavele/pull/104) merged. Read [Agent 4 recovery instructions](docs/agents/agent-4/continuity-2026-12-25.md) for binding inventory, D1 restore and rollback steps, and the [sanitized local snapshot archive](https://github.com/Spidy092/shubhavele/tree/6220fccac42e0fe4bc5240787b70b5e731e17b56/continuity/local-snapshots). The archive is historical, not a checkout to deploy. Earlier branch and PR exports are snapshots.
- [#100](https://github.com/Spidy092/shubhavele/pull/100) restored D06 and D07 after #94. All 16 directions cover 139 unique requirements. [#98](https://github.com/Spidy092/shubhavele/pull/98) moved all 60 owner waits to review. [#93](https://github.com/Spidy092/shubhavele/pull/93) refreshed 67 evidence fields. All three merged. Preserve the [domain and RSVP preflight](docs/phase0/d06-d07-production-preflight.md).
- Merged development batches: [#95](https://github.com/Spidy092/shubhavele/pull/95) settings and grace period, [#97](https://github.com/Spidy092/shubhavele/pull/97) languages and retention, [#99](https://github.com/Spidy092/shubhavele/pull/99) domain ledger and RSVP, [#101](https://github.com/Spidy092/shubhavele/pull/101) support, handover, branding and trials. Verify runtime wiring separately. Do not treat a merged module as a live feature.
- Latest recorded provider readback in #104 lists password and Google capabilities enabled, signed-out /admin/ and /api/session denied with 401, and Studio sign-in/health reachable. This supersedes older capability observations below. Verify OAuth end to end, enrolled MFA, operator scopes, authorized workspace and private media before claiming acceptance. No new cloud check in this documentation pass.

## Agent 3 evidence outside main

Two QA commits remain outside this baseline on `agent3/quality-integration`. Review the [comparison](https://github.com/Spidy092/shubhavele/compare/c6976d46a3835fe546dd0a6bca7027057207be85...03fc7fca55920846872606f0bd6e92b461424c10) and reconcile the six files by ID against current main. Preserve newer findings. Avoid wholesale replacement from this older branch.

- [defects.csv](https://github.com/Spidy092/shubhavele/blob/03fc7fca55920846872606f0bd6e92b461424c10/docs/agents/agent-3/defects.csv)
- [reconciliation-2026-12-25.md](https://github.com/Spidy092/shubhavele/blob/03fc7fca55920846872606f0bd6e92b461424c10/docs/agents/agent-3/reconciliation-2026-12-25.md)
- [review-60-classification.csv](https://github.com/Spidy092/shubhavele/blob/03fc7fca55920846872606f0bd6e92b461424c10/docs/agents/agent-3/review-60-classification.csv)
- [review-60-classification.md](https://github.com/Spidy092/shubhavele/blob/03fc7fca55920846872606f0bd6e92b461424c10/docs/agents/agent-3/review-60-classification.md)
- [template-approval-records-37.md](https://github.com/Spidy092/shubhavele/blob/03fc7fca55920846872606f0bd6e92b461424c10/docs/agents/agent-3/template-approval-records-37.md)
- [quality-dashboard.html](https://github.com/Spidy092/shubhavele/blob/03fc7fca55920846872606f0bd6e92b461424c10/qa/agent-3/reports/quality-dashboard.html)

All 60 distinct classification IDs match the 60 main review rows. Agent 3 recorded 53 awaiting integration, 3 in progress, 1 awaiting testing and 3 technically blocked (DEV-28, LIVE-01, LIVE-07). These are earlier assessments. Re-evaluate against the merged batches before changing delivery states. No acceptance implied. All 37 design records remain pending review in this snapshot. The report pins 29 editable/publishable and records 9 viewport checks per design. Check rights, fluent copy, print and accessibility separately.

Retest A3-DEF-016 and open A3-DEF-021 (/review/* routing) and A3-DEF-022 (Google pilot gate). Compare #104 with older QA before changing any route or closing defects. Preserve denial for private links. Do not assume a working OAuth journey from a capability flag.

To retrieve the exact QA snapshot in an authorized clone:

```sh
git fetch origin agent3/quality-integration
git show 03fc7fca55920846872606f0bd6e92b461424c10:docs/agents/agent-3/review-60-classification.md
git diff --stat c6976d46a3835fe546dd0a6bca7027057207be85...03fc7fca55920846872606f0bd6e92b461424c10
```

## First session

1. Read [AGENTS.md](AGENTS.md), [engineering map](docs/phase0/README.md), [agent protocol](docs/phase0/01-agents.md), [status history](docs/PROJECT-STATUS.md) and the assigned ticket. Preserve uncommitted work. Run in a clean authorized checkout. Use a separate worktree per agent.
2. Check git status, fetch remote refs and compare the live PR heads, base and file diffs. Check automatic Pages and Worker deployment triggers before pushing. Never force push, delete another agent's work or merge all historical branches.
3. Check the merged decision log and work register. Review the remaining engineering and release dependencies individually.
4. Review the PR inventory below before writing code. Do not duplicate an existing change. Freeze an exact integrated revision for QA. Never infer deployed behavior from a branch name, receipt date, build, or a successful HTTP response alone.
5. After every batch push the scoped branch, record SHA, PR, remaining blockers, exact test results and next action. Check remote SHA matches local HEAD. Never rely on a /tmp file or chat-only handoff. If an agent runs out of tokens, transfer ownership explicitly. Never wait on an inactive agent when independent work is available.

```sh
git status --short --branch
git fetch origin --prune
git rev-parse origin/main
git log -8 --oneline origin/main
git branch -r --no-merged origin/main
gh pr list --state open --limit 100
gh pr view 103 --json state,headRefOid,baseRefName,mergeable,statusCheckRollup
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

Delivery snapshot: 55 blocked, 60 awaiting review, 23 in progress, 11 awaiting integration, 20 ready, 2 explicitly deferred, zero awaiting owner decision. All 171 registered evidence paths exist in the baseline tree. Check content and current test results before accepting anything.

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

### Recovery checkpoint | 25 December 2026 UTC

Rechecked GitHub main `b98f55c901ab30599a2a3f4b06324dca464b2d53` after PRs #89, #82 and #47 merged and reran the tests below. No deployment, remote restore, migration or production configuration change was performed.

- **D1 production recovery remains unverified.** The earlier device login timed out. Wrangler reported no active login and the D1 inventory request failed before export. No fresh production export or live-data restore has been verified in this check. Historical Time Travel evidence alone cannot establish recoverability.
- **R2 production recovery remains unverified.** No confirmed read-only object access or independent current deletion and withdrawal journal was available for this check.
- **Local recovery tests passed** with 20 passes, zero failures and zero skips on synthetic data. They cover inventory drift, preflight checks, stale restores, private proof access after revocation and original photo recovery. Repeat with the pinned dependencies installed.

```sh
node --test scripts/ph0/restore-inventory.test.mjs scripts/ph0/restore-preflight.test.mjs studio-source/recovery/tests/synthetic-restore.test.mjs studio-source/service/tests/private-proof-portability.test.mjs tests/paid-original-photo-restore.workerd.test.mjs
```

Resume from the [binding inventory](docs/agents/agent-4/continuity-2026-12-25.md). Reconfirm each target against Cloudflare. Use an owner-only directory outside every checkout with `umask 077`. Run `node_modules/.bin/wrangler d1 export "$DB_NAME" --remote --output "$BACKUP_DIR/$DB_NAME.sql"` for each confirmed database. Record timestamps and SHA-256 privately. Import each dump into a separate empty local SQLite database and check schema, migration ledger, integrity and foreign keys. Exports are separate snapshots.

For R2, use bucket-scoped read-only access. Compare a private inventory of keys, sizes, metadata and content hashes against the isolated recovered copy. Reconcile with the matching D1 references and independent current deletion and revocation records before considering any recovery safe for use. Keep private inventories, logs and backups out of Git. Never test a restore against production.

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

## Open PRs before this documentation update

- [#103](https://github.com/Spidy092/shubhavele/pull/103) D07/D10 tombstone-gated RSVP erasure, D06 hostname resolver and D22 overage approval — `agent3/owner-decisions-batch5-d07-d10-d06-d22` → `main` at `bbdd0d1e9576e0ede713841465055bd8923a8e70`
- [#90](https://github.com/Spidy092/shubhavele/pull/90) Optional normal printable owner account entry — no public art or release — `review/printable-owner-account-entry-20261224` → `review/printable-protected-worker-20261224` at `8ef54b30bf5f5dbedf51d252770b990e6eb72c11`
- [#89](https://github.com/Spidy092/shubhavele/pull/89) Normal Studio directory: retain exact authorized selection on refresh — `review/studio-directory-refresh-context` → `main` at `92ef1a8dddd8910b35fc3b19d9e5598dbc16a92f`
- [#82](https://github.com/Spidy092/shubhavele/pull/82) Customer invitation creation: stable owner-scoped recovery and truthful list states — `review/customer-create-intent-20261224` → `main` at `ffd64ab9c0b7d5693345994f5219cc190068a125`
- [#47](https://github.com/Spidy092/shubhavele/pull/47) REQ-085 optional controlled invitation access boundary — `review/req085-controlled-invitation-access-20261224` → `main` at `373b8c16a3665c6fc51eb7e4fbb29352d01e6cec`
- [#23](https://github.com/Spidy092/shubhavele/pull/23) Protect Google sign-in for the existing verified owner during pilot — `review/google-owner-pilot-20261224` → `main` at `d08ceaf362a9d5cc478cc5ab4ecb77287a980516`
- [#21](https://github.com/Spidy092/shubhavele/pull/21) Add deterministic Free-plan founder Studio deployment config and runbook — `review/founder-release-config-20261224` → `main` at `8af0534aa0c67908b0d0aa7b5c4bf4ce1de4eff1`

Review #103 first against merged #97 and #99. Verify optional migrations, RSVP deletion/restore fences, domain resolution and explicit overage approval with isolated fixtures. Do not apply optional production migrations by default. #96 closed unmerged. Check equivalent main source before reusing it. #90 has a separate base. Verify #21 and #23 against current infrastructure before considering either.

## Branch recovery

Snapshot tips are references, not a merge plan. Check patch equivalence before recovering older work. Fetch all refs and inspect any additional branches created since this inventory.

- [agent2/studio](https://github.com/Spidy092/shubhavele/commit/974bae026379ea9a0043cc4a0e8a201305083ad9) — `974bae026379ea9a0043cc4a0e8a201305083ad9`
- [agent3/application-completion](https://github.com/Spidy092/shubhavele/commit/854ec198aabeee106b6796bd2cda449a9f4af534) — `854ec198aabeee106b6796bd2cda449a9f4af534`
- [agent3/clean-post-pr13](https://github.com/Spidy092/shubhavele/commit/8ab3fe7ba074582ef8136323066aab0c07274dcc) — `8ab3fe7ba074582ef8136323066aab0c07274dcc`
- [agent3/owner-decisions-batch1](https://github.com/Spidy092/shubhavele/commit/c0ef91e8e85efdd7ac684eaf9b32b6cc1da8dcbb) — `c0ef91e8e85efdd7ac684eaf9b32b6cc1da8dcbb`
- [agent3/owner-decisions-batch2-d03-d10](https://github.com/Spidy092/shubhavele/commit/126f9edbe6200e4c20b8994c1ad3464ebdc3ba28) — `126f9edbe6200e4c20b8994c1ad3464ebdc3ba28`
- [agent3/owner-decisions-batch2-rsvp](https://github.com/Spidy092/shubhavele/commit/7266725fe1b8b4454bc1269b37ee4c838881501e) — `7266725fe1b8b4454bc1269b37ee4c838881501e`
- [agent3/owner-decisions-batch3-d06-d07](https://github.com/Spidy092/shubhavele/commit/7acf00d7459ef66e6f98fa7f621f88fe4a463656) — `7acf00d7459ef66e6f98fa7f621f88fe4a463656`
- [agent3/owner-decisions-batch4-d09-d15-d19](https://github.com/Spidy092/shubhavele/commit/665c32cafc660087c5e190b71945a361d142e5c8) — `665c32cafc660087c5e190b71945a361d142e5c8`
- [agent3/owner-decisions-batch5-d07-d10-d06-d22](https://github.com/Spidy092/shubhavele/commit/bbdd0d1e9576e0ede713841465055bd8923a8e70) — `bbdd0d1e9576e0ede713841465055bd8923a8e70`
- [agent3/quality-integration](https://github.com/Spidy092/shubhavele/commit/03fc7fca55920846872606f0bd6e92b461424c10) — `03fc7fca55920846872606f0bd6e92b461424c10`
- [agent4/production-integration](https://github.com/Spidy092/shubhavele/commit/2132a23edfe1679db447f08cf2607b1db1950346) — `2132a23edfe1679db447f08cf2607b1db1950346`
- [development/customer-platform](https://github.com/Spidy092/shubhavele/commit/cce72017a505171bf8f444fce260b71eb5178e41) — `cce72017a505171bf8f444fce260b71eb5178e41`
- [integration/customer-studio-qa-20261224](https://github.com/Spidy092/shubhavele/commit/0077e83eb4755e32501297bab9a292a3c6fe0c0a) — `0077e83eb4755e32501297bab9a292a3c6fe0c0a`

A new agent needs repository access, the pinned toolchain, provider authorization for live work, and the approved operator for MFA. Verify access to originals, licensed assets, secure backups and secret storage separately. GitHub cannot establish whether other workstations have unpushed commits, stashes, local-only files or private correspondence. Do not commit these blindly.

## Copy into a new agent session

> Read AGENT-HANDOFF.md and AGENTS.md in Spidy092/shubhavele. Start with docs/phase0/design-readiness/10-readiness.md and follow the UI/UX workflow above for every affected product surface. Read the Shubhavele design skill, its SaaS reference library and UX-01 before UI work. Check main, open PRs and provider evidence before editing. Report which scope you own, work on the highest unblocked item, test it, push the scoped branch and provide the verified remote SHA and handover. Preserve owner approvals, existing customer authentication and restricted release gates. Never claim deployed or accepted without evidence. If blocked, document the specific missing dependency and continue independent work.
