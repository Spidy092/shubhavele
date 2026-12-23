# Local capture to private gallery proof · review boundary

Verified against review commit `56ea2c95e7fd02ba0d501c28055c3aa34f422f54`. This is a local test of the existing SQLite capture journal and Photo Studio proof APIs, not a new importer, desktop watcher, storage binding or guest feature.

- The journal preserves approved-scope references and byte hashes only. The fixture supplies the completed synthetic file handles and explicit studio/project/event/function/device IDs, then reopens the journal and requires a matching local file before a proof can be prepared. It rejects a different file for the pinned source.
- Actual local Workerd gallery revision, private PNG proof upload, recipient selection and couple-approval routes run with isolated D1/R2. The fixture creates tiny derived PNGs; it does not exercise the Desk browser transformation. Originals, folder paths and capture credentials are never uploaded. The gallery API receives only the existing asset ID, filename, ceremony and derived PNG. An owner of another studio cannot import or read approval. Approval is blocked before a proof exists and remains idempotent after success.
- The exact approved gallery selection is still **not** a source of print-ready originals. A Desk-style selection manifest carries a locally derived source fingerprint, not immutable server evidence. With either no originals or only known review proof bytes, the existing album intake rejects it with `ORIGINAL_UNAVAILABLE`. The local journal still reports pending captures and an unknown source population.

Run with the pinned Miniflare dependency on Linux/Node 24:

```sh
node --test tests/capture-gallery-proof.workerd.test.mjs
```

To wire actual originals, [LIVE-03](../tickets/LIVE-03.md) must provide authorized private staging, verified immutable bytes and durable version locators, plus an explicit mapping from capture event/function/device to studio project/gallery. [DEV-12](../tickets/DEV-12.md) must use that catalogue with the server-authorized approval and original access, not a client-supplied list, review PNG or local journal hash. No real camera, files, hosted access, provider, release or print fulfillment was used.
