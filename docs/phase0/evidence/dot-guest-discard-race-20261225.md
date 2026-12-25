# CU-05 / REQ-028: Naadu local discard transaction continuity — 25 Dec 2026

Scope reservation recorded in #111. Current main `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`; original `src/studio/guest-naadu.js` blob `7617cfe0618584c2922cb77ddc59f97118fc0427`. Only this local guest editor module, one uniquely named regression spec and this evidence are changed. No account service/router, shared config, existing #82 recovery candidate, storage schema, provider or release change.

## Verified red state

On actual reduced Astro /app/?template=naadu in Chromium 158.0.8127.0, fill a fictional local title, wait for browser save, hold the real browser Web Lock, click Discard local draft and accept confirmation. When discard was queued, the title remained enabled. Entered fictional new text while lock was held. After release, the visible editor was blank, but localStorage contained the new text and status said Saved on this device. Reload restored that supposedly discarded text; zero account API mutations. The new focused regression on the original source failed at the expected edit-disabled assertion, while the adjacent concurrent-change preservation check passed (1 failed, 1 passed).

## Fix

Immediately enter the existing busy guard on confirmed discard and disable the preview while the discard transaction is outstanding. Keep the confirmed editor stable through the queued save sequence and actual Web Lock. Display the pending status, clear/hydrate only on acknowledged removal, finally restore controls. A concurrent different browser revision is not deleted; preserve the explicit reload conflict guard. Cancel remains non-mutating. Existing claim, template, save, privacy and remote contracts are unchanged.

## Exact local evidence

- Actual reduced /app Astro 7.4.13 static build passed on original and corrected sources (corrected 2.01s). No full checkout or whole-project build claimed. Node 24.24.0, Playwright 1.65.1, Chromium 158.0.8127.0. Used existing exact Astro/JS/CSS/brand source fixture via connector because private CLI Git checkout is unavailable; all 64 earlier baseline fixture blobs were rechecked unchanged on `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`.
- New `tests/guest-naadu-discard-race.spec.ts`: **2/2 passed**, zero skips, using actual static app and synthetic mocked account service. Real Web Lock delay verifies cancel keeps exact local draft, confirmed discard locks editing/preview/sign-in and clears on acknowledgement, reload remains empty, next explicit edit gets a new local ID; a concurrent different revision held by another real tab survives, stale form locks and reload recovers it. No API mutations.
- Exact unchanged `tests/guest-naadu.spec.ts` baseline isolated 1/1 passed, 33.2s. In combined corrected run the new 2 tests passed but this adjacent test exceeded its 45s timeout at the owner ceremony panel, after local editing, undo/reorder, photo preview, and claim steps. Corrected isolated rerun **1/1 passed, 24.7s**. Do not relabel initial timeout as a pass or claim a full browser matrix.
- `node --check src/studio/guest-naadu.js` passed. Corrected exact source Git blob `387e292847b2d43b03a00afedeefd0531f20a90a`; regression `febebcb2eacddb964609a0cbfcb44394ba7e7a35`.

At final recheck, 37 active agent/dot/customer branch comparisons and 11 open PR path lists (including #121) had no overlap with these three reserved paths. Scope-specific independent review still required. No production traffic, provider mutation, deployment, release, acceptance or broader offline recovery completion claimed.
