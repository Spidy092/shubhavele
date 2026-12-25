# DEV-08 · exact combined trial engineering candidate · 26 Dec 2026 IST

Controller [reservation #8073722771](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8073722771), fresh main `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`. A **source-only combined integration branch**, not main merge, formal acceptance, release, live schema or deployment. 59 current open PR file lists checked. The 12 reviewed candidates below are represented once, with 34 distinct prior changed paths (32 added, 2 modified), this new receipt makes 35. No source modifications beyond those exact existing reviewed blobs. #203 three identical files already present in #214 incorporated once. #222 final app ancestry and sibling #223; Studio #213 and siblings #215/#218; independent #201/#204. The only active outside overlaps #121/#139 are intentional shared index path but exact disjoint create/list hunks; index change only +import and +dispatch after ordinary support. Main existing preimages exact: trial module 92ed8307, index 64702c61. Exclude #196 (assigned existing settings test owner), #197/#199 and all unrelated work, unbuilt K UI (read-only workspace). Preserve other owners' branches.

## Exact candidate CI (previous heads, not combined)

All 12 directly checked terminal Phase 0 offline contracts = success. These are prior head receipts only.

| PR | Exact head | Phase0 run |
|---|---|---|
| #202 | `18e74f5097d1ac286dfcf68536312129b2bc1b0b` | [51814756472](https://github.com/Spidy092/shubhavele/actions/runs/51814756472) |
| #203 | `874b4b9deabc3b683db323e6ff9040337d1975b8` | [51814758310](https://github.com/Spidy092/shubhavele/actions/runs/51814758310) |
| #205 | `587b616c1c54a92a7edabea0c72718e943d40c48` | [51815113835](https://github.com/Spidy092/shubhavele/actions/runs/51815113835) |
| #214 | `728d3e338d6b993bf6b36a65ff1a018fb8b1b67d` | [51825542825](https://github.com/Spidy092/shubhavele/actions/runs/51825542825) |
| #217 | `f348e39bd639ba5d15099b9706295216e9bde3dd` | [51826313809](https://github.com/Spidy092/shubhavele/actions/runs/51826313809) |
| #222 | `3be68a004fd52bd15bec2ce624461b1dcbefd1bc` | [51830376017](https://github.com/Spidy092/shubhavele/actions/runs/51830376017) |
| #223 | `8ef20277999b6804279f2b092916d04de456aa3d` | [51830446597](https://github.com/Spidy092/shubhavele/actions/runs/51830446597) |
| #213 | `09265b9bdaed8f7a09e9dff7d65eaca6814c7f3b` | [51825447524](https://github.com/Spidy092/shubhavele/actions/runs/51825447524) |
| #215 | `6da6454c338d23767e8dbd8e040f10535fb1dd88` | [51825759030](https://github.com/Spidy092/shubhavele/actions/runs/51825759030) |
| #218 | `fb14c8a841a12dc50d40899d4f8fc45191815af2` | [51826378937](https://github.com/Spidy092/shubhavele/actions/runs/51826378937) |
| #201 | `114ba3d79f9083d8a6648fc627543465097355e2` | [51814711669](https://github.com/Spidy092/shubhavele/actions/runs/51814711669) |
| #204 | `af5879edad29a69f9f1155fc2564a2f3ee780232` | [51814995313](https://github.com/Spidy092/shubhavele/actions/runs/51814995313) |

## Exact tree manifest (34 prior paths)

| Path | Blob |
|---|---|
| `docs/phase0/evidence/dot-dev08-versioned-trial-policy-2026-12-25.md` | `8af67834535ececd1935ce43476affd95c41f725` |
| `tests/dot-wave6-studio-trial-policy.test.mjs` | `c898ef321e9b5560678464283b115ae0ccbe63b7` |
| `workers/application/studio-trials.mjs` | `fcc36ec81ab8fe036f08a99607fd0a6991497db2` |
| `docs/phase0/evidence/dot-studio-trial-policy-persistence-2026-12-25.md` | `37d7ba24a197bc1259c6c5848aa6fe0d36e64230` |
| `tests/studio-trial-policy-persistence.workerd.test.mjs` | `2bbc51016c8adbe85e32ebe543446714ede359a0` |
| `workers/application/optional-migrations/studio-trials/0002_trial_policy_snapshot.sql` | `b5c480efe1a464ad7d0e738affca235de6fa0a9b` |
| `docs/phase0/evidence/dot-dev08-trial-request-intents-2026-12-25.md` | `9fa4cbd34081046c96c56a380a3f47d1cd564933` |
| `tests/studio-trial-request-intents.workerd.test.mjs` | `e61fabaf35b2764122d3d0489afcaeb2f645b0e1` |
| `workers/application/optional-migrations/studio-trials/0003_request_intents.sql` | `bfaa10d64ad3369dcb53f521141d378bab1c031e` |
| `docs/phase0/evidence/dot-dev08-trial-pending-connected-2026-12-25.md` | `66eddc542885db7a256c18a3e403ce75ef18a9b3` |
| `docs/phase0/evidence/dot-dev08-trial-pending-policy-status-2026-12-25.md` | `87730b6dd2866caf84e1f6e1e05b89f9555b2814` |
| `docs/phase0/evidence/dot-dev08-trial-status-entry-2026-12-26.md` | `6906f26ceed7a73fe6363513396de7eca97dd968` |
| `tests/fixtures/studio-trial-status-local.mjs` | `990df6e3bcf00564d0a791b8f1d538ad62e02b88` |
| `tests/studio-trial-status-entry.workerd.test.mjs` | `0e5e9aa25ae3ba41e63e78eebde06959304c3fcf` |
| `workers/application/index.mjs` | `556a48352e9e0b494a7cc62b75e544e9a91a8f5f` |
| `workers/application/studio-trial-status-entry.mjs` | `32efd2be05bef8c84c9ed3c1b47cae2bf9ff7a4a` |
| `docs/phase0/evidence/dot-dev08-trial-review-decision-2026-12-25.md` | `5cba4d828a20aa2568bb1ab96a6e86d23fd153ef` |
| `tests/studio-trial-review-decision.workerd.test.mjs` | `96c95b3a21807c4f484c971776a7f5c9dedcfe7f` |
| `workers/application/optional-migrations/studio-trials/0004_trial_review_decision.sql` | `1f2af54ac546672cbbfd38425ac6dc31ceda3346` |
| `docs/phase0/evidence/dot-dev08-trial-workspace-projects-2026-12-25.md` | `5b2cca8fafea60ea6d4188850b72d7c7f02d88ba` |
| `studio-source/service/proposed/0013_trial_workspace_projects.sql` | `7b44641c647a9e6dc4ee41680aa6216ede358a50` |
| `studio-source/service/tests/trial-workspace-projects.workerd.test.mjs` | `a1e8c6ed591f88a39716204923cc2299f1418f84` |
| `studio-source/service/trial-workspace-projects.mjs` | `bc7b02505b280435a36068dc4a140ec514d78cc6` |
| `docs/phase0/evidence/dot-dev08-trial-workspace-continuity-2026-12-25.md` | `d52548c49c3db71a21213ebd62b177322e112f1e` |
| `studio-source/service/tests/trial-workspace-continuity.workerd.test.mjs` | `04a05ec0889c669c81f60c940e839f2e12823379` |
| `studio-source/service/trial-workspace-continuity.mjs` | `2425aafd9dc42c079cd383cb0c5ef3106e27f3ad` |
| `docs/phase0/evidence/dot-dev08-trial-proof-metadata-20261225.md` | `ba479835e5fee6aa6e439604cb78894a9cdc7f3c` |
| `studio-source/service/proposed/0014_trial_proof_metadata.sql` | `2f4f8b9a07c33eccfe77cdd3dafe15a64b713e46` |
| `studio-source/service/tests/trial-proof-metadata.workerd.test.mjs` | `0cf097ed93c2c590efdfceec736ce2f3dc394fe1` |
| `studio-source/service/trial-proof-metadata.mjs` | `14ec38818d452f011c291101bed2c4857389e890` |
| `docs/phase0/evidence/dot-dev08-project-seat-usage-contract-2026-12-25.md` | `df98772c7653be6d830e2c48c6494e274854906e` |
| `studio-source/service/tests/trial-project-seat-usage.workerd.test.mjs` | `1f410c35efb285c4107073d13c84158e0b23af64` |
| `docs/phase0/evidence/dot-dev08-proof-usage-metadata-2026-12-25.md` | `4c3eaecc07fd48f05f2d3d3566bacadff6547d8d` |
| `tests/studio-proof-usage-metadata.test.mjs` | `23166f4a94584f514a8169a3edf7f0434de4dc8b` |

## Verification boundaries and next action

Independent app/source union map J 19 files and Studio/evidence map H/I/L 15 files checked against fresh main and original leaf trees. Combined exact candidate peer review pending. Prior native/pure evidence remains in exact individual docs, not combined test execution: #202 normalized policy7/7; #203 snapshot3/3; #205 intents3/3, #214 composed6/6, #217 expanded9/9 (overlapping suites, do not add); #222 actual ordinary local read2/2; #223 review metadata1/1; #201 measurement1/1; #204 proof metadata4/4; #213 workspace/projects1/1; #215 continuity2/2; #218 final proof metadata suite recorded in retained evidence. **Combined native suite not run here**: selected cloud filesystem is read-only, controller instructed no local workaround; source union only via authorized connector. No duplicate full runner. Existing designated full build/test owner must verify actual combined exact app focused policy/persistence/intent+status/review schema/ordinary local GET suites and Studio data fixtures, then full pinned checks/build and independent final review before any main integration. No protected tests or actual provider/grant/activation performed.

Local default-off app GET existing known opaque receipt and proposed historical values actually verified at original #222, not ordinary signup, team approval, active trial access or current usage. Review metadata itself is not authoritative approval; Studio separate trial workspace/project/proof metadata/continuity remain unmounted data paths awaiting coherent trusted reviewed handoff. Actual trusted current settings read adapter, signup/receipt provenance and mounted applicant UI, authorized team action, resource enforcement, expiry and paid conversion/continuity remain separate. No fake purchase, role, social notification, actual identity, real data, production migration or commercial change. Controller sole main merge; no inferred project acceptance or completion percentage.

Rollback this union branch only; existing drafts remain exact. If integrating #203 or other ancestors separately, reconcile exact blob equality and do not apply same delta twice.
