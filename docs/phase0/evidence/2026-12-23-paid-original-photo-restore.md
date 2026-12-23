# Restored paid photo: retry the original publication, not newer edits

Review [`d2c740d4177492eed6b819662524703f286c6a2b`](https://github.com/Spidy092/shubhavele/commit/d2c740d4177492eed6b819662524703f286c6a2b). This is distinct from confirming a corrected candidate or retrying a transient Worker/lease interruption. The verified owner keeps the purchased candidate after a confirmed first-publication photo failure and the exact original private bytes are subsequently restored.

Actual local Workerd/D1/R2 with a fictional owner and in-memory gateway established one synthetic paid order, capture, entitlement and immutable purchased revision. A missing photo resulted in the typed media failure and no guest page. The owner saved different private text without selecting a replacement. After restoration of the exact original private bytes and metadata, retrying the existing generation before its backoff elapsed still did not publish. Once due, the same retry published the purchased text and original image at the same allocated signed-out link. The newer draft and old private checkout preview were unchanged; the original payment, entitlement, capture, revision and publication identity stayed intact. A subsequent retry returned the same guest bytes and ETag. Gateway counters did not increase during publication; external egress was zero.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/paid-original-photo-restore.workerd.test.mjs
```

**1 passed, 0 skipped** (18.31 s Node test runner). Narrow evidence for [REQ-052](../tickets/REQ-052.md) and [REQ-053](../tickets/REQ-053.md); no product source changes, provider verification, storage restore authority, browser workflow, actual deployment, or formal acceptance.
