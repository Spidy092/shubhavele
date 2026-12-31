# REQ-030 · Native ordinary upload removal race

31 December 2026. Reservation #111 comment 8244398274. Evidence-only new test on actual main `aa2fcfb3538766675c00536a03781200e0f20588`. Exact native test blob `a8d2676450279cba3c4c7e565f431ca46d6cc786` preserved from reviewed NEVER MERGE verifier [#882](https://github.com/Spidy092/shubhavele/pull/882), head `64ae344e4c6955c6dd11900bf31aac8d8f65c29a`, workflow blob `243be7908c383bd5cfe5a2493f8daeac67057450`. Two independent source reviews GO; all 16 explicit existing source/runtime pins passed. This durable candidate adds only the frozen test and this receipt; no verifier workflow or production source change.

## Actual evidence

- Native verification [run 52902658633](https://github.com/Spidy092/shubhavele/actions/runs/52902658633), job 163780901706: SUCCESS, exact checkout, current source/test-only delta, locked dependencies, pinned Chromium, ordinary apex-primary application check/build, and selected native test all passed.
- Companion Phase 0 offline contracts [run 52902658514](https://github.com/Spidy092/shubhavele/actions/runs/52902658514), job 163780901015: SUCCESS.
- Native test aggregate 2/2 passed, zero failures, process 7344.101 ms. Cover 3548.136 ms, section 3296.171 ms. Each case logs 3 upload attempts (first aborted before dispatch), 2 accepted native local upload receipts, and 2 target-only saves (removal, then a later explicit replacement).

Each case creates a fresh disposable fictional local owner/draft, synthetic 1-pixel PNGs, actual compiled Customer app served in Chromium with an isolated native Worker/D1/R2 fixture. An ordinary disconnected upload attempt is followed by a deliberate retry. A real local 201 is held from the browser while the target is deliberately removed; the native save is acknowledged. On releasing the late upload acknowledgement, the removed target remains absent with no additional save. Reopening preserves the exact removal and sibling/section metadata. A later explicit file choice attaches through the same ordinary native route, saves exactly once, and survives reopening. Unexpected network/API writes and egress are fenced. Historical mocked-REST regression `tests/studio-upload-replacement-race.spec.ts` and #816 native identity fixture `tests/customer-native-media-control-identity.browser.mjs` are reused as behavioral and fixture references, not repeated.

## Scope and limits

Local ordinary verification only; no actual customer/account/media data, external provider, production mutation, payment, deployment, shared access authority, release authorization, physical erasure/orphan-retention conclusion, hosted evidence, or formal acceptance. No product defect was reproduced. The current main was still the tested base when preparing this evidence; no intervening source drift. Do not merge verifier #882. Controller owns disposition and serial integration of this evidence-only candidate.
