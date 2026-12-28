# Actual Admin Save dirty-feedback mounting · 2026-12-28

Controller scope [#111 8143966729](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8143966729). Ordinary fictional presentation only. No authentication, data authority, settings activation, provider, API, protected route or deployment changes.

## Baseline and correction

Main `14413c3c180963c228dcdf1f175ac98ca8e7a4ff` with merged SYS #393 helper `public/admin-policy-dirty-status.mjs` blob `691bf54b13bad5857cb471d2f449ae53583021b3`. All 77 open PR changed-file inventories returned with no reserved-path conflict; refresh main remained the same and #394 was the only newly listed PR with disjoint files. The handler baseline `4fb72089529d04da816b5ed52cb1b04b176944c3` left "Saved revision 2." visible after ordinary input. This was causally reproduced using the actual client module and fictional DOM event harness, not a native browser capture.

Import the existing helper as same-directory `./admin-policy-dirty-status.mjs` in the existing public client. The current Astro configuration uses static output and default public asset handling, the existing Admin page loads same-origin `/admin-policy-save.mjs` with script-src 'self', and the helper is already a sibling public asset. No worker, route, CSP or HTML change required. Update only confirmed Saved feedback after named input/select input while idle/unlocked. Preserve revision summary, current fields and values, existing clearCorrection, request construction, validation, operation UUID, busy lock, recovery lock, acknowledgement interpretation and explicit Save. No autosave, retry, reconciliation or status overwrite when Saving/conflict/unconfirmed/denied. No assignment to output if text unchanged.

Candidate client blob `d1f69034b8bbd8d80fead6c6b07e32febaac4419`. Extended the existing native fixture with the sibling public asset allowlist, accepted-save → edit without a POST or revision mutation, and locked conflict → edit without changing recovery guidance or re-POST. Fixture blob `837c849994f4ee41c2106ddaec57e514e01ee8cb`. New exact handler regression `tests/admin-policy-save-mounted-dirty-status.test.mjs` uses a fictional DOM and mocked fetch, imports actual on-page client module rather than reimplementing its handler.

## Developer test receipt

Temporary exact source mirror, Node 24.
- Baseline exact handler + helper, same new test: `node --test tests/admin-policy-save-mounted-dirty-status.test.mjs`: **4 pass, 1 fail**. Actual stale "Saved revision 2." vs expected "Unsaved changes." Exit 1.
- Candidate exact handler, same new test: **5 pass, 0 fail**. Exit 0. Positive dirty/repeated edit/explicit subsequent Save, unchanged revision/other form/no extra fetch; initial and pending status; conflict and unknown lock; existing registration named correction and denied status.
- Candidate plus unchanged SYS helper suite: `node --test tests/admin-policy-save-mounted-dirty-status.test.mjs tests/admin-policy-save-dirty-status.test.mjs`: **11 pass, 0 fail, 0 skips**.
- `node --check tests/customer-submission.workerd.test.mjs`: exit 0. Existing full native D1/Chromium suite, build and actual operator session **not run here** (isolated connector mirror, missing Chromium binary). Existing working native runner should run `POLICY_BROWSER_TEST=1 CHROMIUM_PATH=/path/to/chromium node --test tests/customer-submission.workerd.test.mjs` against exact draft and verify actual focus/status/retained fields/no post-on-edit. Native browser, public asset build/serve, independent review and CI remain separate gates, no hosted claim.

Rollback only these four reserved paths. Preserve all existing live/deployment/authority holds.
