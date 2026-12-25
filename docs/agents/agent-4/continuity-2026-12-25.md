# Agent 4 production continuity · 25 December 2026

Read [AGENT-HANDOFF.md](../../../AGENT-HANDOFF.md) first. The source baseline for this update is main `67824283d55421eab21c73e2d437a27964ac83b0`. The active provider deployments are separate from GitHub main. No Worker, D1, R2, DNS, grant or paid-service change was made in this handoff.

## Provider readback and recovery

The signed-in Cloudflare dashboard showed the following active versions. These are the dashboard version prefixes. Resolve full IDs and verify the active deployment again before any release or rollback.

| Worker | Active version | Last documented rollback and boundary |
|---|---|---|
| `shubhavele-live-application` | `18adf445` | `a85d20db` from the migration-free native Admin entry receipt. Preserve auth and existing bindings. |
| `shubhavele-live-studio` | `789c4f0b` | `6098e2f5`, or reviewed inactive OFF `2f577d96`. Retain additive Studio D1 and owner data. |
| `shubhavele-live-delivery` | `5362f099` | Independent published invitation delivery. Resolve a known-good previous version in dashboard before changes. |
| `shubhavele-live-operator-access` | `c4d7cc23` | Private service. Verify a known-good version in dashboard and preserve audit history. |

Bindings freshly checked in the Worker settings:

| Worker | D1 | R2 | Service |
|---|---|---|---|
| Application | `DB` → `shubhavele-live-app` | `DRAFTS`, `PUBLISHED_HTML`, `PUBLIC_ASSETS` | `OPERATOR_ACCESS` → operator Worker |
| Studio | `DB` → `shubhavele-live-studio`, `EVALUATION_STUDIO_DB` → `shubhavele-owner-evaluation`, `FOUNDER_STUDIO_DB` → `shubhavele-founder-qa` | `PROOFS`, `EVALUATION_STUDIO_PROOFS` | `IDENTITY` → application Worker |
| Delivery | None | `PUBLISHED_HTML` | None |
| Operator Access | `DB` → `shubhavele-live-operator-access` | None | Keep private and unrouted |

Application secrets present by name: `BETTER_AUTH_SECRET`, `AUTH_EMAIL_OUTBOX_KEY`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`. Preserve the existing values in Cloudflare. `AUTH_FROM`, `APP_ENV`, `APP_ORIGIN`, `APP_PRIMARY_HOST_TARGET`, and `GOOGLE_CLIENT_ID` are configuration variables. The approved sender and Google callback belong to the current production origin. Keep secret material and provider-generated configuration in the owner-controlled secret store. Do not recover keys from old chat, local logs or Git. Regenerate provider credentials only via the provider and an approved rotation. A Better Auth secret change can invalidate sessions. Preserve the outbox key until queued records are drained or an approved migration handles them.

### Migration and backup evidence

- **Application D1:** base `0001_auth` through `0006_commerce`. The customer cutover applied 0005/0006 and verified the ledger was current then. The later native Admin release receipt records the optional native pricing, support case and template lifecycle `0001.sql` schemas applied separately and verifies the native TOTP schema. Do not replay optional migrations automatically. [Stage 2 receipt](../../phase0/evidence/native-super-admin-stage2-live.md)
- **Studio:** the separate base production database was initialized with 0001–0003. The owner evaluation database has a separate applied set 0001, 0002, 0003, 0009, 0011, 0012, 0013, 0015, 0016, 0017 and the later 0018 booking/directory migration. Do not apply this set to the founder or paid database. [Initial evaluation](../../phase0/evidence/owner-studio-evaluation-live.md) · [0018 receipt](../../phase0/evidence/owner-studio-operations-evaluation-live.md)
- **Operator:** the separately bound D1 has its own production ledger. Inspect it before any change. PR #95's `0004_business_settings.sql` was merged as source only. No batch #95/#97/#99/#101 schema or product activation was applied in this handoff.
- **Backup availability:** the current application D1 dashboard shows a seven-day Time Travel window. A previous private export was restored locally, passed SQLite integrity and foreign-key checks, and passed the 0005/0006 migration rehearsal. The earlier temporary export is unavailable in this session and no current durable export or independent R2 restore drill was verified. Before another release create a fresh bookmark, export each affected D1 to a private durable owner-controlled location outside Git, hash and restore locally, compare schema and FK integrity, and rehearse the exact pending changes. Inventory private R2 versions/objects and test recovery with revoked/deleted objects kept revoked. Store recovery artifacts separately and keep the affected D1/R2 scopes distinct.

### Deploy and roll back

1. Reauthorize the Cloudflare account through the official owner flow. If using Wrangler, use the project-pinned version and temporary least-privilege access. Check `npx --no-install wrangler whoami`, `deployments status --name <worker> --json`, and `d1 migrations list <database> --remote --config <private-config>`. Redact identifiers and never dump secret values. The browser session was available for this readback. Wrangler was not authenticated.
2. Verify the exact target and full version IDs, active binding/route inventory, existing published links and rollback version. Check Pages branch controls and build behavior. Keep the historical locked config as reference and generate the current private config from authoritative provider metadata.
3. Use the component-specific runbooks. Dry-run the exact candidate, verify backups and compatibility, obtain independent release approval, and keep production-only deployments scoped to the existing apex. Release and validate one surface at a time. [Native Admin refresh](../../../ops/cloudflare/native-admin/ADMIN-UI-REFRESH-RUNBOOK.md) · [Studio evaluation operations](../../../ops/cloudflare/studio-production/OWNER-EVALUATION-OPERATIONS.md)
4. Roll back only the affected Worker to the exact reviewed known-good version using the documented official version deployment procedure. Recheck active traffic, protections and bindings. Undo only routes introduced by that release. Preserve data, new writes, audits and compatible additive DDL. D1 Time Travel is recovery after an incident and requires an approved data-loss/replay plan. It is not a routine Worker rollback.

### Live checks in this session

`/`, `/app/`, `/app/operator-mfa/`, `/desk/sign-in/`, `/desk/home/` and `/desk/health` returned 200. Studio health reported ready. `/admin/` and `/api/session` denied a signed-out visitor with 401. Customer auth reports Google and password enabled. Customer password email delivery, verification, dashboard API, secure session persistence and logout passed in the earlier production customer test. A new owner MFA enrollment, scoped operator use, and authenticated Studio workspace and private media acceptance were not performed in this session. `/research/competitors/` returned 200 while an unknown path returned 404. Check this Pages route against the expected launch policy.

## GitHub continuation

- [#102](https://github.com/Spidy092/shubhavele/pull/102) merged at `bdc04ac47103fc932b15ee31fb7ea5344e16795d`. `AGENT-HANDOFF.md` exists on main.
- [#100](https://github.com/Spidy092/shubhavele/pull/100) preserves both owner approvals. [#98](https://github.com/Spidy092/shubhavele/pull/98) moves exactly 60 rows into engineering review. [#93](https://github.com/Spidy092/shubhavele/pull/93) updates 67 evidence pointers and preserves all delivery and acceptance states.
- [#95](https://github.com/Spidy092/shubhavele/pull/95), [#97](https://github.com/Spidy092/shubhavele/pull/97), [#99](https://github.com/Spidy092/shubhavele/pull/99), and [#101](https://github.com/Spidy092/shubhavele/pull/101) merged through GitHub. Their combined exact source passed 11 focused tests on disposable Workerd/SQLite. The four PRs add source and tests without wiring new production routes. No deployment or migration was performed. The next application work is route wiring and full user journeys, privacy deletion integration, settings controls, configured entitlements, and per-requirement evidence. Keep Cashfree and real biometrics disabled.
- [#89](https://github.com/Spidy092/shubhavele/pull/89) changes Studio directory runtime and needs integrated browser/scope verification. Draft [#90](https://github.com/Spidy092/shubhavele/pull/90) has a stale feature base and conflicts. Drafts [#82](https://github.com/Spidy092/shubhavele/pull/82) and [#47](https://github.com/Spidy092/shubhavele/pull/47) require current auth/owner and private-delivery review. Draft [#23](https://github.com/Spidy092/shubhavele/pull/23) is an older Google pilot without current checks. Draft [#21](https://github.com/Spidy092/shubhavele/pull/21) is an earlier Founder config and must be compared to the newer owner evaluation receipts before reuse.
- [Remote branch and SHA inventory](remote-heads-2026-12-25.tsv) and [open PR inventory](open-prs-2026-12-25.json) are point-in-time snapshots. Refresh with `git ls-remote --heads origin` and `gh pr list --state open --limit 100`. Agent 3's four application batches are all on remote and merged. Other Agent 3 branches are preserved remotely. This audit cannot see another agent's unpublished checkout.
- [Historical local source archive](https://github.com/Spidy092/shubhavele/tree/d032188ee032695d6ba60ab4eb168c5c0a9ef433/continuity/local-snapshots), branch `archive/local-shubhavele-work-20261225`. It holds sanitized snapshots of two dirty historical checkouts. Their originals are untouched. The excluded-path manifests record what was withheld, including unverified review/media assets and one credential-shaped sample. No private backups or logs are archived. The detached PR #94 checkout's Python cache is generated. The separate old owner-decision checkout contains superseded documentation; the authoritative decisions and correction are merged on main. Disposable batch merge commits contain only the pushed PR content.

## Exact restart commands

```sh
gh repo clone Spidy092/shubhavele
cd shubhavele
git status --short --branch
git fetch origin
git rev-parse origin/main
gh pr list --state open --limit 100
npm ci
bash scripts/ph0/run.sh
npm run check
npm run build
npm run test:customer
node --test tests/{business-settings.workerd,hosting-lifecycle,locales-and-retention,custom-domains.workerd,rsvp-export-and-ui.workerd,owner-decisions-batch4.workerd}.test.mjs
```

Use the repository's pinned Node version and a disposable worktree for further scope-specific implementation. Review the 60 engineering-review rows individually. Record conditional blockers rather than reopening approved decisions. Production dependencies still include owner MFA enrollment and verified scoped grants, an authenticated Studio evaluation with separate approved trial/paid activation, current durable backup and R2 recovery evidence, and provider/D10/tenant readiness before custom-domain or RSVP rollout.
