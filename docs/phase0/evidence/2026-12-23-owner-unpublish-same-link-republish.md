# Verified-owner take-offline and same-link republish

Review [`d4cb9584c9bed336dadeabc3a6239fd8c1d40f91`](https://github.com/Spidy092/shubhavele/commit/d4cb9584c9bed336dadeabc3a6239fd8c1d40f91). Existing tests cover conditional R2 writes, a tombstone after two live versions, and normal republish. The composed customer fixture now also exercises an ordinary verified owner taking the current paid invitation offline then reopening the same guest link with a newly selected saved version. This is the current customer API, not a UI control or a restore procedure.

The real owner `/unpublish` accepted one generation (repeat key converged). While it was queued, the previous live ETag still worked. Once the publication Worker committed the tombstone, signed-out GET and HEAD on the same link returned `404/no-store`, even with the old validator and Range; owner draft and original checkout preview remained private. Saving a different title while offline did not reopen the link. Explicit republish accepted one newer generation (repeat key converged) and did not restore visibility until promotion. Thereafter the same public ID and path gave 200 with new content and ETag. Paid order/capture/entitlement rows and in-memory provider counters did not change during either operation.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/customer-journey.workerd.mjs
```

**1 integrated test passed, 0 skipped** (10.00 s, all 30 imported preimages matched this review). Expected fixture-only readiness and outage errors were logged. Narrow local evidence related to [REQ-049](../tickets/REQ-049.md), [REQ-051](../tickets/REQ-051.md), and [REQ-054](../tickets/REQ-054.md); no new runtime or UI control, hosted cache/CDN or direct-photo URL removal proof, legal takedown/retention policy, real payment, or formal acceptance.
