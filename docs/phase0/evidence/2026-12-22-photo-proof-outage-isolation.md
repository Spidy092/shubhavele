# Local evidence: a private proof-service outage does not stall invitation checkout

**Backlog:** DEV-29, a bounded degraded-mode rehearsal. The Phase 8 operational
exit and linked LP field cases are not closed; D23 remains open.

**Review baseline:** `b80057d384368212ad412ae01e2611f744bd5241` before this
test-only change. Runtime source blobs used by the test were matched to that
revision. The fixture has independent local Workerd workers, D1 databases and
R2 stores for the invitation application and Photo Studio. The read-only
delivery worker is bound only to the invitation's published HTML store.
Photo Studio's fixture seeds a verified purchase and team-operator record,
then provisions an owner and creates a gallery, proof and couple pass through
the actual API. No real customer, gateway, email,
provider or load traffic runs here.

Run from the project root with the pinned test dependencies:

```sh
node --test tests/customer-journey.workerd.mjs
```

The original customer journey already rehearses a publication-store failure.
This adds a **different** interruption: only Photo Studio's private proof reads
and writes fail after a synthetic PNG is stored. Verify:

- The allowed recipient sees a private, non-cacheable error. Gallery metadata
  remains readable with the same pass; the failed upload writes no proof row
  and creates no additional object.
- During the interruption, a separate invitation creates its synthetic TEST
  order, verifies the mocked gateway capture and schedules publication. An
  already published guest page keeps its exact HTML and ETag; the new guest
  page contains the correct invitation and no private gallery information.
  Reconciliation does not create a second order or publication job.
- Restore only the interrupted fixture binding. The same private pass can
  read the exact stored proof again; the operator can retry the failed upload, with
  no duplicate object or replacement grant. Any unmocked outbound attempt
  fails this fixture.

Result on the pinned local source: **1 passed, 0 failed, 0 skipped**. The
existing journey emitted its intentional application error during the earlier
publication-store fault, then completed the new private-store interruption.

This provides no evidence about hosted binding configuration, Cloudflare
account-wide quota/CPU contention, rollback or backup restore, real checkout or
webhook delivery, throughput/latency targets, field operators or continuity on
physical capture devices. No production settings or policies are changed.
