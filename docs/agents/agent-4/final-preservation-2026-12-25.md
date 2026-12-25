# Final preservation checkpoint · 25 December 2026

Start at [AGENT-HANDOFF.md](../../../AGENT-HANDOFF.md) and the [production runbook](continuity-2026-12-25.md). This checkpoint is documentation and archive work. No features, provider changes, deployment, migrations or access changes were made.

## Git audit and recovery

For every located Shubhavele checkout, run or record the shared worktree metadata for:

```sh
git status --short --branch
git worktree list
git branch -vv
git stash list
git ls-files --others --exclude-standard
git log --branches --not --remotes --oneline
git status --short --ignored=matching
```

Initial observations, before archive verification:

| Checkout | Modified tracked files | Untracked paths | Stashes | Local-branch log above cached remote refs |
|---|---:|---:|---:|---:|
| Historical wedding design | 16 | 365 | 0 | 0 |
| Historical private Naadu review | 6 | 0 | 0 | 5 |
| Historical owner-decision docs | 0 | 0 | 0 | 0 |
| Detached PR #94 review | 0 | 2 Python cache files | 0 | 0 |
| Agent 4 integration checkout | 0 | 0 | 0 | 8 |
| Detached Batch 5 test checkout | 0 | 1 dependency symlink | 0, shared | 8, shared |

Cached remotes were stale in several older checkouts. The fresh GitHub clone fetched all heads and tags, independently checked the remote archive and application branches, and recovered main `c6976d46a3835fe546dd0a6bca7027057207be85`. It materialized 5,286 tracked files, reported a clean checkout, found zero submodule gitlinks and zero LFS-attributed paths, and passed `npm ci` and `bash scripts/ph0/run.sh` with bytecode output disabled. The Git LFS extension is not installed here. The recovered main does not require it. The stale Mallige worktree directory was absent and its branch tip is on GitHub. The unrelated CRM repository was observed and left untouched. Its local changes are outside this Shubhavele backup.

[Final remote branch/commit inventory](final-remote-heads-2026-12-25.tsv) · [Final open PR snapshot](final-open-prs-2026-12-25.json). These snapshots predate this checkpoint commit. Verify live refs before resuming. #98, #93, #102 and #104 are merged. D06 and D07 stay approved. At the recovered baseline the work register has 171 rows, zero awaiting owner decision, 60 awaiting engineering review, 55 blocked, 23 in progress, 11 awaiting integration, 20 ready, and two explicitly deferred. All 171 acceptance states stay open.

## Archived and withheld material

- [Local source archive at `6220fccac42e0fe4bc5240787b70b5e731e17b56`](https://github.com/Spidy092/shubhavele/tree/6220fccac42e0fe4bc5240787b70b5e731e17b56/continuity/local-snapshots): a fresh GitHub checkout retrieved both tracked patches and matched them byte-for-byte to the accessible local work, covering all 22 working tracked edits. It matched Git object hashes for all 124 archived untracked wedding files, including screened review/source text and 31 registered demo art/font assets. The historical Naadu patch and a sample Lotus asset were recoverable. Do not deploy the archive.
- Original local edits were not cleaned or overwritten. The 365 wedding extras still exist locally. Of these, 124 have verified GitHub copies and 241 are recorded in the archive exclusion manifest, chiefly reference/review media and generated files. The unverified sample portrait remains local. Eight historical Naadu paths were withheld, including binary material, a log and one file with a credential-shaped value. The five original private import/review commit objects were not pushed verbatim. Their screened source delta is in the archive. No unpreserved tracked application edit was found among the accessible working diffs.
- [Exact old documentation ref](https://github.com/Spidy092/shubhavele/tree/0838c2ea2d2583800d1415ab6c91b19cf470a60d), `archive/owner-decisions-pre-review-20261225`. The contents are superseded by main and must not be merged again.
- [Exact Batch 5 test tree](https://github.com/Spidy092/shubhavele/tree/99a38c220085326fd5c1a96210a530bec9620ecc), `archive/agent4-batch5-test-tree-20261225`. This is a reproducible test merge. PR #103 remains unmerged because of the erasure authorization and revocation findings.
- No Shubhavele stash was present in the checked repos. Ignored dependency/build outputs, generated caches, local Wrangler/Miniflare state, logs and superseded temporary reconciliation CSVs were not copied to Git. The previously used private SQL exports were not present. Verify a fresh durable backup outside Git before the next release. No credentials, private customer photos, tokens, cookies, or raw database backups were published. Inaccessible worktrees outside the observed environment cannot be certified.

## Agent 3 evidence from GitHub

All six [pinned QA files](../../../AGENT-HANDOFF.md#agent-3-evidence-outside-main) were retrieved from `agent3/quality-integration` at `03fc7fca55920846872606f0bd6e92b461424c10`. The classification has 60 rows: 53 awaiting integration, three in progress, three technically blocked, and one awaiting testing. The 37 template records remain pending review. The defect register, dashboard and reconciliation report are preserved at that revision. Their point-in-time implementation and delivery counts do not supersede current main. The separately merged product batches still require production wiring and end-to-end acceptance.

## Restart

```sh
gh repo clone Spidy092/shubhavele
cd shubhavele
git fetch --tags origin '+refs/heads/*:refs/remotes/origin/*'
git status --short --branch
git rev-parse origin/main
gh pr list --state open --limit 100
git show origin/agent3/quality-integration:docs/agents/agent-3/review-60-classification.md
npm ci
PYTHONDONTWRITEBYTECODE=1 bash scripts/ph0/run.sh
```

Agent 3: fix [PR #103’s recorded blockers](https://github.com/Spidy092/shubhavele/pull/103#issuecomment-8056618032) and reconcile the 60 rows against merged source and actual route tests. Agent 4: renew scoped provider access, verify backups, and run independent postflight before any authorized release. Last dashboard-observed Worker versions were application `18adf445`, Studio `789c4f0b`, delivery `5362f099`, and operator `c4d7cc23`. The [production runbook](continuity-2026-12-25.md) records actual binding names, required secret/variable names, migration evidence, seven-day application D1 recovery window, exact deploy/rollback procedures, and the unverified owner MFA/Studio, durable D1 backup, and R2 restore dependencies. No staging is authorized. Keep Cashfree and real biometric processing disabled.
