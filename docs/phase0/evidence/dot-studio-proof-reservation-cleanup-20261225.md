# Dot Studio proof reservation cleanup · 25 December 2026

Scope: source-only lane C from coordination issue [#111](https://github.com/Spidy092/shubhavele/issues/111). Baseline main `b98f55c901ab30599a2a3f4b06324dca464b2d53`, original `review.mjs` blob `5c098bc0ca1dc8544694dc00b99d06b9c0c8fcca`. Read the root agent instructions, handoff, owner decisions and log, Studio handover, UX-01, DEV-10, DEV-12, DEV-13, REQ-097, REQ-109 and the phase 0 rules. D10 private storage, revocation, verified deletion and retention remain applicable. D13 exact scoped review and D22 configured limits remain unchanged. No new policy values.

## Reproduced behavior

Metered proof upload reserved bytes before R2 writes, but its failed readback and lost-authorization cleanup paths deleted the D1 reservation immediately after issuing an R2 delete. A successful return from the transport alone was not evidence of object absence. Three synthetic cases reproduced capacity being released despite unverifiable cleanup, including after authorized membership was withdrawn during the upload.

The correction stays within `studio-source/service/review.mjs`: a fresh storage key must be unreferenced by a committed proof and confirmed absent by R2 readback before releasing its reservation. If object removal or readback cannot be confirmed, or D1 is unavailable, the pending reserve stays for reconciliation. An exact retry is denied when a reservation still exists. Existing settlement and unknown commit-handling remain unchanged. No global router, identity, data schema, booking, shared register or provider changes.

## Executed developer verification

Isolated temporary reconstructed source and dependencies fetched at the exact baseline SHA through GitHub; authenticated git clone was not available. Node 24.24.0, npm 11.21.3, Miniflare 5.20261210.0 (repository-pinned native Workerd, disposable D1 and R2). No actual hosted requests, user media, biometric data, bills, credentials or deployment. Transport outcomes are injected to exercise ambiguity; actual storage and accounting use the emulator. This is not evidence that R2 has returned an incorrect deletion acknowledgement in production.

From `studio-source/service`:

- `npm ci --ignore-scripts --no-audit --no-fund`: installed 33 packages in isolated cache.
- Baseline `node --test --test-concurrency=1 tests/proof-reservation-cleanup.workerd.test.mjs`: 1/4 passed, 3 expected causal failures on vanished reservation, zero skips.
- Corrected `node --check review.mjs`: passed.
- Corrected `node --test --test-concurrency=1 tests/proof-reservation-cleanup.workerd.test.mjs tests/production-entry.workerd.test.mjs`: 5/5 passed, zero failures/skips (four focused cases and one existing production-entry smoke).
- Corrected `node --test tests/hosted-album-production.workerd.test.mjs`: 1/1 passed, zero failures/skips (existing exact revision approval, private delivery and shared gallery/PDF storage).
- Candidate source blob `18b64ee9a388b0cfc1ac6ea8f35d580b3c46a786`; new focused test blob `c85f7fed67796f2024fd0e18910cb62d7ae747c0`; verified by local Git hash-object.

Focused results: retained bytes after no-op deletion; verified removal re-enables retry; ambiguous readback retains capacity even if object is gone; mid-upload membership revocation prevents final object reference and retains unresolved cleanup reserve.

## Remaining gates and rollback

Independent review and retest against latest integrated revision required. Full project check/build and browser acceptance were not run in the reconstructed subset. No browser/visual changes. Private data inventory, service retention intervals, expiry notice schedules, journalled reconciliation of orphaned keys, legacy/external proof integrity and restored D1/R2 inventories remain separate work. Do not clear retained reservations without independently verifying object absence and referenced proof records, and do not treat this source change as closure of DEV-10, REQ-109 or D10. Rollback is a source-only reversion; do not delete accounting or objects, and do not restore previously revoked access.
