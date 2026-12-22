# The outage journey tests checkout denial separately from payment verification

On [28fefaf](https://github.com/Spidy092/shubhavele/commit/28fefaff3b5ae60576d0fccb035b80a06361a41e), the broader disposable Workerd journey replaced published storage with a fixture that lacks `put` and then expected the stale checkout Resume endpoint to succeed. The readiness gate intentionally refuses to hand out a session under that condition. The unchanged exact application/payment module blobs `0bfb0892f922900b80092e4f4756cfc13e166f7f` and `3b003a45cf9fa07a9f910de9dec9921cf8393d9c` independently reproduced `503 CHECKOUT_STORAGE_NOT_CONFIGURED` at the test assertion before any cooldown change.

The test now asserts the existing split: stale Resume is denied with the fixed redacted 503 and no new entitlement. The owner sees a held existing order with no session, then the existing authenticated status endpoint can verify that same captured order while publication remains unavailable. The checkout quote/revision stay frozen. The rest of the identical native fixture still requires publication retry after storage restoration, one entitlement, a frozen signed-out guest snapshot, stable republish and isolation from private Studio storage. No Worker, validation, checkout policy, price or entitlement changes are in this fixture patch.

`node --test --test-concurrency=1 tests/customer-journey.workerd.mjs`, using an isolated Workerd/D1/R2 bundle and synthetic checkout:
- Original fixture at the exact pushed worker: **1 expected assertion failure**, not a pass.
- Corrected fixture at the same unchanged pushed worker: **1/1 passed, no skips** (~30 seconds).
- Identical corrected fixture combined with the separate dual-cooldown candidate: **1/1 passed, no skips** (~39 seconds).
- Syntax and `git diff --check` passed.

This locally strengthens [REQ-045](../tickets/REQ-045.md), [REQ-046](../tickets/REQ-046.md) and [DEV-06](../tickets/DEV-06.md) evidence; it does not authorize or verify hosted Cashfree credentials or production.
