# REQ-084 · scriptless calendar proof transport · 28 December 2026

## Exact scope

Refreshed base: `527f1b4a04294f22eac55e35cfca1c580679bd66`.

Changed only `tests/ceremony-lifecycle-proof.test.mjs` and this evidence file. The test still renders the same CLI-generated HTML with JavaScript disabled. Playwright now fulfills that exact HTML at an intercepted local `.invalid` URL. External HTTP(S) requests remain aborted and counted. Existing assertions continue to check the visible title, HTML escaping, downloadable ICS start time, and removal of the download after postponement.

The earlier handoff observed the final browser case fail when Chromium opened the artifact through `file://`. A disposable local-route diagnostic passed all five cases. This change keeps that transport in the owned test so the native download check runs through a local browser origin.

## Verification

- Node `v24.22.3`, `/usr/bin/chromium`.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium node --test --test-concurrency=1 tests/ceremony-lifecycle-proof.test.mjs` passed **5/5** in 2.33 seconds.
- The test asserts an empty external-request list and runs with JavaScript disabled.
- `bash scripts/ph0/run.sh` passed **12 Python tests and 119 Node tests**.

This is local scriptless artifact evidence. Persistent event lifecycle, public republish, already-downloaded calendar updates, template parity, hosting terms and D05 policy remain separate work.
