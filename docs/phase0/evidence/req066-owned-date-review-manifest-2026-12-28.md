# REQ-066 ordinary owned invitation date: evidence-only compatibility handoff

Controller authorization: issue #111, comment 8139600198. Review base main `052bff4f29ce05b58eedda49c685cbf8357edd1c`. The frozen patch was prepared against reviewed PR #364 head `59e5f228331a3415fbf68c5da5976005bf244b50`, **not main**. Agent 3 should assess in a disposable copy only. This draft neither applies nor integrates the patch, changes product files, or authorizes propagation of held #351–364, a merge, or deployment.

## Exact patch identity and source boundary

- Evidence patch: `req066-owned-date-only.patch`; Git blob `3cba7c1a3f54392ee51501d9c5dc7a4fe9adc1e8`; SHA-256 `ccd23da1ba645bd1963c52fdd5df4e4f5eb47551db2d081247947009e25bcab8`.
- `public/app/studio.js`: parent `5ea87f9ae87387d81d2612931f1f00631ba197bc` → final `996796fc1af80c4f78deeb5ae70afea2b2530e61`.
- `src/pages/app/index.astro`: parent `1b0c5e50c75eab23c13989e1d12749e22c794eb4` → final `e11a395e71f8ece0ccfa829e45606182599724cc`.
- No Worker, guest field, storage, auth, payment, or publication authority changes. Canonical date contract `workers/shared/invitations.mjs` blob `1cacc9024f2a23310874b96131db51d0af474658` unchanged. Only the two product files are represented in the inert patch. Applicability check passed against the exact original parent fixture, not current main.
- Final compiled one-route HTML blob `bb18813af23c19452e2e6eceeb71cccb4ce6e023`, served JS equals final source. Local manifests Git `8a181a4020cffde62f265496204838089f7756da` (203 prior pins) and `8a57ca5dd2a51debf6fa875e4e9fd077d5a8c914` (204 final); both fully rehashed with zero mismatch. No compiled assets included.

## Test and receipt identities

All tests used a fictional verified local owner, disposable native Worker and actual compiled Customer route. No real account, media acquisition, payment, guest or public delivery. Historical J test `8f57d1093ea64aa3ef9e1d2ca57554cb0abeec10`, evidence `2c7a42130911bb9c94c7f8909915348b874e1bf9`, raw `907d9ab2d7617d348a5808b6ab5e0f8194af193f` were reported as 1F/1P; the exact files are absent after workspace restoration, not reconstructed or rerun. New separately authored tests:
- `customer-owned-date-correction-new.browser.mjs`: `cf509a92d4683c9033dc5b5f4cee5b2d3b13759b`.
- `customer-owned-date-native-partial-recovery.browser.mjs`: `cd04044a8adf2c80c16279b3fa923e5992de1ba6`.

| Local run | Exact raw Git blob | Raw SHA-256 | Observation |
|---|---|---|---|
| Initial new date correction | ea670fd6a3d49d9e9abd389387ab20c6e2e161ad | 94998e918c55d93c1c56a588ab071c41906efb1a33e9ccfacf8eb1514565236a | 1/1 pass, 14.438s test / 18.952s process |
| Native partial causal baseline | 08c30e3f30bd1a5b7c6aa28f4f3ce8443c4008db | 02c11d26cfe5464dc561688d93a506ba66c68d1f65aa8d720d0cfb506fa68469 | 0/1; real keyboard partial blank badInput true, Delete blank badInput false but aria-invalid persisted; autosave assertion not reached |
| Final combined serial tests | 713ff13176dd6a5dd0525b4c7af92c8f382b0f7e | 00e507eb5bb123ede72dae91695ea72afa3d1a6c349fe04430b5b919ee7f4a91 | **1P/1F**; partial recovery passed 27.515s, original case failed at initial editor visibility before any date input, 29.183s; no proved cause |
| Final unchanged individual original date test | d121d5a5461905ec0a1901bfca1b5fa49b3fc9ae | 26996f8741145f0b8c8d8721d74d64c1a8032df5c2fe6360accaecd5101660ae | 1/1 pass, 27.196s / 34.052s, same source and artifact, no test or timeout change |

Initial local one-route build 3.81s raw Git `f3984e243f91ffce89198dba0eb8635af4fc98ba`, SHA-256 `353740b5289b82bcfc8b7e16bc5f7cceee3dc8271e217d2ac638e0fd24925fb7`; final local one-route build 7.39s raw Git `2531313c73956c57dfe4dbd92379ebc4698dda54`, SHA-256 `abe06c83aa5b73f5cff3bbf04703ddc2ff9e318b080f9c04960ca863cacff2ce`. Cumulative local evidence Git `2f39bfaa08cd311266e410a2763ca0053b22e66b`, SHA-256 `50279fcac82fe656223c384a16d33a97a315c1bc6260cf30af3ae2b50989155f`, preserves initial evidence `b5fb466636a47e6b002d6ae1646b8dd1871a7ed4`.

Selected final observations: 10000-01-01 shows associated date guidance and invalid state, no debounce or explicit-save PUT, explicit Save focuses date, unrelated title retained; leap 2028-02-29 and optional blank save and reopen with exact version increments. Real native keyboard partial value stays blank; Delete clears badInput and resumes exactly one pending autosave, reopening preserves unrelated title and blank date. Both selected cases passed at final source in separate executions, **not a clean combined 2/2**. No rerun for this handoff; historical, mixed, and corrected receipts distinct. Test sources and raw receipts are identified by hashes but are not published in this evidence-only pair. No full build/typecheck, physical device, formal scenario acceptance, or current-main compatibility claim.
