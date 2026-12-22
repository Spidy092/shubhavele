# Measure a local restore inventory handoff

For an **already prepared, isolated exercise**, generate the counts and content
digests that step 2 of [restore preflight](./restore-preflight.md) needs:

```sh
node scripts/ph0/restore-inventory.mjs < measured-local-inventories.json
node --test scripts/ph0/restore-inventory.test.mjs
```

The first command never opens a snapshot, reads a provider, makes a backup,
replays a denial or routes traffic. It reads JSON from stdin only. Use it with
synthetic/disposable evidence or manifests separately obtained within an
approved isolated drill; do not supply secrets, customer records or images.

Input uses the same opaque `scope`, `source`, and `target` objects as restore
preflight. Declare `target.routing: "isolated"`. Add a `bindings` array with one
row per required role. Customer roles: DB, DRAFTS, PUBLISHED_HTML, PUBLIC_ASSETS.
Photo Studio roles: its independent DB and PROOFS. Every row contains:

- `role`, and distinct opaque `sourceRef` and `targetRef`.
- `expected` and `observed` arrays, independently measured from the source
  export and isolated destination. Each entry has a stable binding-scoped
  `key`, nonnegative integer `bytes`, and lowercase content `sha256`.
  The key is an opaque name within this comparison, not an openable path.
  Use the same key and content-hash rules on both sides. A provider ETag,
  claimed upload size, or restamped source rows are not measurements.
- Use `[]` only after confirming an empty binding. Missing arrays, duplicate
  keys, missing roles or reused bindings cannot produce an inventory.

The tool compares deterministic, versioned digests over exact names, lengths
and SHA-256 hashes. Source listing order does not affect a digest; a renamed
object is still different even with identical bytes. It does not normalize
keys or echo names/hashes of individual objects. Select the `inventory` array
from `inventory-matches` output and add it to the same-scope preflight record.
An exit of 1 with `inventory-mismatch` names just the mismatching binding roles;
invalid input produces a blocked reason code. A match only compares these
lists. Independently replay current denials, make the known-allowed probe,
and get operator review before calling any restore usable. This is not a
production backup format, provenance attestation, retention rule, or approval.

The test measures actual bytes of a freshly created disposable SQLite file
and synthetic object copies, then verifies that renaming one guest object
blocks the same CLI comparison even though file bytes and counts are unchanged.
