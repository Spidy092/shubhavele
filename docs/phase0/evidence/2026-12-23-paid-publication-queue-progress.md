# Native publication queue: a failed photo does not stall healthy invitations

Review [`9cbd2fdcf4a033682497b5a591c307bcab7aaf011`](https://github.com/Spidy092/shubhavele/commit/9cbd2fdcf4a033682497b5a591c307bcab7aaf011). The isolated native Workerd/D1/R2 fixture seeds four independent, already-paid synthetic invitations and records their real initial publication jobs. The rows are fixture prerequisites; this is not payment verification. The real application scheduled handler and the separate delivery Worker run with no provider configuration or outbound traffic. A controlled clock advances only fixture ticks.

On the first scheduled tick the oldest due invitation's missing private photo produced a typed retry, while two healthy first publications completed. The fourth remained queued under the existing per-tick bound, then went live on the next tick while the oldest job was deferred. The failed guest link was 404/no-store; healthy signed-out links each served their own complete content. After the exact original cover was restored, one tick just before its observed due time left it untouched, and the tick at due recovered its original generation. Healthy HTML and ETags, all payment/capture/entitlement rows, and all immutable revisions remained unchanged during recovery. No new shared preview was issued.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/paid-publication-queue-progress.workerd.test.mjs
```

**1 passed, 0 skipped** (7.37 s Node test runner; 19 exact reviewed source preimages). Narrow [REQ-053](../tickets/REQ-053.md) failure-isolation evidence, not a throughput/load claim, cross-worker lease contention test, provider check, hosted cron proof or formal acceptance. No runtime/deployment or policy changes.
