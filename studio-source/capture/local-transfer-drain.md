# Offline transfer-drain estimate (LP-21 arithmetic only)

The [booking and operating cost brief](../../docs/phase0/11-commerce.md)
specifies ideal transfer time from bytes and measured upstream bits per second,
and allows a drain estimate only while upload exceeds incoming work. This
helper performs only that arithmetic. It is not an operating limit, admission
decision, booking quote, retry schedule, readiness indicator or new UI.

```js
import {estimateLocalTransferDrain} from './studio-source/capture/local-transfer-drain.mjs';

const result = estimateLocalTransferDrain({
  pendingBytes:'300',              // known current total, not a journal page
  uploadBitsPerSecond:'800',      // measured useful upload rate
  incomingBitsPerSecond:'500',    // measured new backlog rate over the same window
});
// Synthetic values only: 3 seconds ideal transfer, 8 seconds net drain.
```

Pass each observation explicitly as a nonnegative safe integer, a canonical
decimal integer string or `null` for unknown. Rates are bits per second,
pending size is bytes. Set an unavailable, stale or noncomparable observation
to `null`. The caller must obtain both rates for the same scope and window,
and supply a separately confirmed outstanding count. The capture journal
tracks pending *references*, not transfer acknowledgment; a page or visible
retry group is not a verified total. No camera or cloud telemetry is read here.

Result quantities are decimal strings or null, with estimates rounded up to
whole seconds. Zero measured upload gives no ideal estimate; equal or higher
intake gives no drain estimate. Known zero bytes is only an empty snapshot,
not proof of continued capacity. Rates are assumed steady in the calculation,
not promised. The helper does not establish shared account headroom, reserve
capacity, set a risk threshold, accept money, promote queue entries or declare
an asset live.

```sh
node --test studio-source/capture/tests/local-transfer-drain.test.mjs
node --test studio-source/capture/tests/*.test.mjs
```

Five focused arithmetic tests passed on Linux/Node 24; all 36 local capture
tests passed, zero skipped. No device, venue link, quota, storage, provider,
staff handover or field throughput was measured. To exercise actual LP-21,
first qualify a producer and scope (D16/D20), use an approved isolated path
and capacity policy (D22/D23), record a comparable observed sample of arrival
and useful upload with the exact pending bytes and oldest pending age, and
compare the estimate with observed recovery. No priority, capacity or fallback
choice is inferred here. The field case remains **Not run**.
