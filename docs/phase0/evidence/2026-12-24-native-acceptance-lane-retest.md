# Independent native acceptance retest: snapshots, replay, save, isolation and previews

2026-12-24 UTC. Exact baseline `2ec7219dbf07be60a86adcabbae2157ed975151e`. This supplement uses the same audited native fixture and pinned dependency environment as [AT-B06 retest](2026-12-24-at-b06-native-exact-retest.md). Six additional unmodified test files were fetched at this exact commit and each Git blob SHA verified before materializing into the isolated directory. No application change, real provider service, hosted data or customer communication. The test extension from the other evidence file was not part of these commands.

| Native test path | Exact Git blob |
|---|---|
| tests/at-b04-publication-snapshot-promotion.workerd.test.mjs | f1216ceda24c016ba8070f6d8a111da89cfee77f |
| tests/at-c03-payment-delivery-publication-replay.workerd.test.mjs | 76f94c8b4244af0f542e8c7073d569729f886544 |
| tests/draft-save-acknowledgement.workerd.test.mjs | 57b44c368041f2aa4ca254534965aedbc58a7cf1 |
| tests/owner-account-switch.workerd.test.mjs | 67ce10cd6575bf49f57df690254ed0c3c54b6c14 |
| tests/preview-last-credit.workerd.test.mjs | 94441f651add0c62033952ff6a2c6ba7318c2dad |
| tests/preview-sibling-revocation.workerd.test.mjs | ae4ad5ffd7056c87a1446a3fcd5bd73325366b03 |

Command from isolated checkout, with the same environment options and pinned dependencies specified in the linked evidence:

```sh
node --test --test-concurrency=1 \
  tests/at-b04-publication-snapshot-promotion.workerd.test.mjs \
  tests/at-c03-payment-delivery-publication-replay.workerd.test.mjs \
  tests/draft-save-acknowledgement.workerd.test.mjs \
  tests/owner-account-switch.workerd.test.mjs \
  tests/preview-last-credit.workerd.test.mjs \
  tests/preview-sibling-revocation.workerd.test.mjs
```

Result: **6 passed, 0 failed/skipped/cancelled** in 15.079 seconds. SHA256 stdout: f021fa6aacc4ee82663ba27f0f32ebbb6eb8b44b744cc8867bc2f93a4bc5601e.

| Acceptance ID | Covered assertion | Remains open |
|---|---|---|
| AT-B04 | Complete prior A stays available through synthetic artifact and promotion failures. Exact selected B goes live, not newer draft C. | Full hosted delivery/cache behavior, approved release/policy conditions and formal acceptance. |
| AT-C03 | In-process signed provider webhook replay converges with owner recheck and recovers lost live-write receipt. | Actual Cashfree provider sandbox end-to-end, outage/provider reconciliation and acceptance approval. |
| AT-B01 | Concurrent accepted saves acknowledge their own committed draft. | Browser/device recovery/acknowledgement and broader save/error UX. |
| AT-D01 | Native real personal account-switch fixture isolates private drafts; stale guest claim resumes only in original account. | Hosted identity/provider flow and resource authorization across full journey. |
| AT-B03 | Atomic final preview-slot claim and exact millisecond expiration; revoking one preview withdraws HTML/image while preserving sibling and draft. | Customer-facing UI, deployed privacy/cache/in-flight handling and any outstanding sharing business rules. |

All remain local partial evidence, **not formal acceptance**. No execution register or requirement completion status was altered. The requirements and acceptance scenarios are not equated to the number of individual tests.

```text
✔ AT-B04 retains complete A during artifact and promotion failures, then serves exact selected B rather than newer draft C (2972.751779ms)
✔ AT-C03 valid webhook replay converges with owner recheck and recovers a lost live-write receipt (2053.105025ms)
✔ each accepted save acknowledges its own committed draft even when another authorized save arrives first (882.672413ms)
✔ a real personal account switch isolates private drafts and a stale guest claim can resume only in its original account (1945.305687ms)
✔ only one authorized tab wins the last account slot; frozen resources expire at the exact millisecond (1862.917063ms)
✔ revoking one outstanding personal preview withdraws its HTML and image without changing its sibling or draft (2130.143545ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 15078.711266

```
