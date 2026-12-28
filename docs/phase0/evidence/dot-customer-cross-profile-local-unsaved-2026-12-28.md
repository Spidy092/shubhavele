# REQ-029 — unsaved content stays local across independently reopened profiles

Candidate on exact main `ffb4e5b89f3a9dfd27fc608442d6c88450714a70`. Controller reservation issue #111 comment 8146211113. QA-only two paths, no product code, production settings, external account, data or provider. The two paths were absent on that base; checked all 76 open PR changed-file sets without overlap. Scope is a separate ordinary regression, not formal AT-B01 or REQ-029 acceptance.

## Existing evidence and incremental assertion

- Existing #399 `tests/customer-continuous-owned-journey.browser.mjs` blob `afeef22cad9b0a92936fba4f892595380d055be5`: author native 1/1, source merge cdbcbd7c. Actual normal local sign-in, one creation, one acknowledged save, fresh independent profile showing exact saved draft, private preview, held-state UI. It does not stage an unacknowledged edit while the other profile opens.
- Existing Dec 26 #290 `tests/catalogue-owner-browser.test.mjs` blob `3a31c53da2b079d56e295d23f7b86ae713632f5d`; `docs/phase0/evidence/dot-at-b01-interrupted-save-reopen-2026-12-26.md` blob `3f189ac093897a45e2f4716cc895bd712e18c929`: author native 1/1 on historic base. It explicitly discards/reloads before fresh context opens, then tests committed-with-held-ACK. That is distinct from this simultaneous retained-unsaved-vs-acknowledged scenario. The original test and evidence are untouched.
- Current editor `public/app/studio.js` blob `51071f9a5df791df77d5440e9d7b7b23cfbe2b6e` schedules an ordinary autosave at 650ms after touch, marks failed network save "Not saved" and keeps text in tab. Therefore the new test rejects the exact fictional draft PUT **before** reaching the native Worker (not a forged successful response), retains naturally failed text, and does not discard/reapply it before opening the other profile.

## Expected outcome

Use the known #399 disposable local same-origin Worker/Miniflare/D1/R2 fixture and actual compiled ordinary /app/. Verified fictional account through capture-only local verification; normal browser sign-in, one create and initial save. First profile edits a new fictional title. Exact auto-save request rejected before forwarding, and in-tab message explains unsaved state. The second independent browser context starts with empty cookies, signs into the same fictional account normally, reopens exact saved ID/version/title, while first profile still displays staged title plus "Not saved". Native DB unchanged; one rejected PUT intention and only one successful prior PUT. Then explicit retry without retyping, exactly one next acknowledged revision, second profile reload/reopen sees exact new persisted title. No extra create, additional update, order, publication, provider, external transport, media, actual account, or live activation; errors/egress and cleanup checked.

Failure cases: any leaking staged value to second profile/native storage before ACK, false Saved, loss of staged text, duplicate retry/update/create, changed IDs/versions, held action or external call fails the regression. No auth/authority bypass, no real users. Browser contexts are not physical independent devices.

## Verification status

Author syntax: Node `--input-type=module --check` on exact candidate source via stdin, exit 0. **Native not run**: this environment lacks authorized dependency checkout and compiled current fixture. Run designated working local runner:
```sh
LOCAL_CHROMIUM=<existing local Chromium> ASTRO_TELEMETRY_DISABLED=1 node --test --test-concurrency=1 tests/customer-cross-profile-local-unsaved.browser.mjs
```
Build actual current ordinary app using previously verified #399 source and dependency pins; capture exact inputs, first outcome, process/case time, cleanup and retained failure if any. Do not rerun unchanged prior scenarios or mark full AT-B01, hosted, physical-device or formal REQ-029 acceptance. Independent peer and controller source review required before integration. No deployment.
