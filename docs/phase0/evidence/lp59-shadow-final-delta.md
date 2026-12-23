# LP-59: shadow-copy final delta and safe read rollback (private local rehearsal)

Decision D08 remains Cloudflare/R2 primary; no alternate provider has been approved. This extends LIVE-14 / DEV-30 with one previously untested slice rather than closing LP-59. Scope: synthetic bytes, explicit operation identities, two local storage adapters, one authoritative ledger and the existing isolated Studio proof reader. No AWS, credentials, external network or deployed route.

## Run

With Node 24+ and the repository's pinned Miniflare installed, from the repository root:

```sh
node --test studio-source/recovery/tests/shadow-route-fixture.test.mjs studio-source/service/tests/private-proof-portability.test.mjs
```

Base: `2b0a15aefa4c052b4f421145fceffd8115224052`. Five new tests and one prior regression, all six executed and passed. The existing test's fixture data/DDL is exported by a shared test helper, not available to any runtime. No public file or application source modified.

## What the tests do

- Begin a switch, acknowledge a concurrent new upload through a second SQLite connection, then complete the switch attempt. The inventory generation no longer matches; stay on the original route, copy the missing object and retry.
- Pause a write after it stores bytes, switch to a fully verified alternate, then resume that writer. It receives no success until retry into the new generation. Idempotent replay does not create a second revision.
- Introduce a partially copied destination, changed bytes and a missing object; never select an inconsistent destination. On reverse migration, copy updates made on the alternate first. A reopened journal returns the correct active store and committed bytes.
- Retire an item during a stalled read. Previously stored bytes, old receipts and rollback cannot resurrect it. Unrelated files and foreign fixture databases cannot be used as this ledger. This protects route visibility; it does **not** physically erase immutable blobs or choose retention.
- Use real local Workerd, a local Miniflare R2 binding and a distinct SQLite BLOB adapter. Send requests through the existing Studio proof endpoint and use its D1 access checks. After switching, add a new immutable proof without changing an earlier frozen proof. A grant for the older edition cannot read the new proof. Revoke that grant on the alternate before switching back. The guest URL stays unchanged; a revoked grant and the wrong Studio make zero proof-object reads, while an unchanged second gallery's same-named proof still returns its exact bytes. No outbound requests.

The rehearsal does **not** enable writing to two real providers. Underlying fixture blobs are immutable by content; unacknowledged writes can leave unreferenced bytes. Byte digest checks are not provider durability evidence. Control records and grants are not migrated. Production cleanup, genuine provider/object metadata semantics, live cache/grant invalidation, load, recovery objectives and any real topology remain unverified.
