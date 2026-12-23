# Commit and QA evidence reconciliation · v1

**Source evidence, not completion or release approval.** This add-only snapshot does not change the backlog, work states, defects, acceptance results, or application. Existing status is copied from the exact canonical snapshots beneath; scope/relationship columns are audit labels, not new official dispositions.

## Pinned denominators

| Item | Verified range or count |
| --- | --- |
| Main and actual merge base | [e1bb23b7](https://github.com/Spidy092/shubhavele/commit/e1bb23b7f11f8e6ebd0803291b37359ab754399b); no behind/diverged commits at either review pin |
| First review commit | [c8714ee7](https://github.com/Spidy092/shubhavele/commit/c8714ee7ff1ac74a1f699bfc08f0fc9b2911ca95) |
| Chronological 106th commit | [cadc2de3](https://github.com/Spidy092/shubhavele/commit/cadc2de3cb1920252f4e8d4c2776e54bf7b74727); this is an ordinal anchor on the verified linear history, not 106 finished requirements |
| Primary pin | [e8165977](https://github.com/Spidy092/shubhavele/commit/e8165977b73de7feb27259e1e20666112d85ea8a) = 126 commits (first 106 plus 20 subsequent), 756 changed-path records |
| Bounded append | [e8165977](https://github.com/Spidy092/shubhavele/commit/e8165977b73de7feb27259e1e20666112d85ea8a) → [6757c033](https://github.com/Spidy092/shubhavele/commit/6757c0336bb8e9f19aadae61c49a664cc35d9f4f) = 7 further commits |
| Combined pinned denominator | **133 unique commits**, **779 commit/path changes**, 741 scoped evidence links, **171 backlog IDs**, **129 official cases** |

GitHub paginated history yielded one exact parent chain; compare results reported 126 and 133 ahead, both zero behind. Every commit was inspected against its direct parent. The first foundation commit exceeded its commit endpoint's 300-file cap: the two complete, non-truncated Git trees yielded 318 changed paths (305 added and 13 modified). The append tree [81bdbddd](https://api.github.com/repos/Spidy092/shubhavele/git/trees/81bdbdddeea9cd1026c426cff22aec3ca3c7bea5) is not a live deployment manifest.

## How to read the files

- [commits.csv](commits.csv): exact SHA, parent, order, historical/local scope, verified file anchors and limitations. 44 commits are explicitly reference/research, test/proposal or runner work, not a change in customer behavior. Runtime entries include local-only prototypes, but no row establishes launch readiness. Refinements, regrabs, selector changes and adopted historical notes are not duplicate completions.
- [commit-files.csv](commit-files.csv): the complete per-parent file list. Repeated paths across commits are intentional; these are changed paths, not net new features.
- [evidence-links.csv](evidence-links.csv): separately curated commit-to-requirement or commit-to-scenario links. A source link, partial local fixture or related analogue is not formal acceptance. Cases were not mechanically copied from broad requirement-to-case gates.
- [requirements.csv](requirements.csv): all 171 IDs. 88 have at least one link from this range and 83 have a mapped local code/test/fixture checkpoint. Other rows remain present and link the canonical source where available; no mapping does not imply code absence everywhere. All 71 file paths extracted from the canonical work evidence resolved to objects in the exact append tree.
- [scenarios.csv](scenarios.csv): all 129 official cases, each carrying its previous [QA crosswalk](../2026-12-22-qa-evidence-crosswalk.csv) scope and independent gate. 68 have at least one commit link and 65 have a local code/test/fixture checkpoint; **129/129 remain formally Not run**. The published crosswalk's 65 direct fixture subsets, 18 analogues and 46 unmapped entries are classifications, not recorded outcomes.

The first pin's work blob e207fa0555baf2d31f57498932446204884c766c shows 82 Partial, 56 Pending, 33 Unreconciled. The separate current source registry at [bd3bf907](https://github.com/Spidy092/shubhavele/commit/bd3bf9070886e07ae79636543cafc6e7415e041d), work blob 68f0840cf549a89f168837534aeb42e0d83cc26b, reconciles those to **105 Partial / 66 Pending**, with all **171 Acceptance open**. The 105 are not completed or launch-ready. [Backlog](../../baseline/Backlog-v3.csv), [work](../../registers/work.csv), [scenarios](../../registers/scenarios.csv) and [execution](../../registers/execution.csv) remain untouched by this audit.

## Selective verification

On the bounded append pin, a disposable source closure was matched to exact Git blobs and independently executed with Node v24.24.0:

```sh
node --test --test-concurrency=1 scripts/ph0/restore-preflight.test.mjs scripts/ph0/restore-inventory.test.mjs tests/delivery-local-portability.test.mjs scripts/ph0/browser-preflight.test.mjs
```

**20 passed, 0 failed, 0 skipped** (10.18 s). This selectively replays restore evidence checks, exact synthetic public delivery read-switch and runner prerequisite tests; it is not a whole-branch build/retest, native cloud restore, or broad cross-browser run. Previous scoped results cited by commit rows were not rerun simply because their evidence links remained valid. Actual Firefox/WebKit availability remains a separate previously observed blocker, not fixed by these Node tests.

Independently still needed: current whole-checkout CI, supported browsers and physical/assistive devices, authorized live-like staging with actual identity/mail and Cashfree **TEST**, paid/published design parity, isolated operational restore, qualified cameras/receipts, print lab and rights/licensing decisions. No hosted service, money, customer data, licensed asset approval or biometric workloads were used in this audit. Later branch changes belong to a separately pinned append and do not change v1's denominator.
