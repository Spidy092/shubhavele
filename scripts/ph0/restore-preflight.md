# Offline isolated-restore evidence preflight

Scope: REQ-064, DEV-29, AT-D04 and the operations runbook. The previous
publication drill exercised snapshot bytes and a surviving newer tombstone;
a matching old database and old object inventory alone do not establish that
a newer withdrawal, revocation, or deletion was replayed.

Run one offline check per product and recovery scope:
`node scripts/ph0/restore-preflight.mjs < restore-evidence.json`.
The passing and denial fixtures are in
[restore-preflight.test.mjs](./restore-preflight.test.mjs).

1. A qualified operator verifies the named source and isolated target in
   the control plane. Use opaque case, tenant, binding and scope references
   only. Never point the exercise at the sole live stores. Customer invitation
   inventory must include `DB`, `DRAFTS` (private uploads), `PUBLISHED_HTML`
   and `PUBLIC_ASSETS` (guest image copies). Photo Studio inventory is its
   separate `DB` and private `PROOFS`; neither product can substitute the
   other's records or buckets.
2. From the source manifest and isolated copy, measure an inventory digest
   and count for each in-scope binding. Use the same measured inventory
   rules on both sides; counts alone cannot establish equality. Record measured
   zero counts and matching digests for genuinely empty bindings; do not omit a
   binding or treat its unknown state as empty. Use the [local inventory handoff](./restore-inventory.md)
   to turn checked content manifests into canonical comparison rows.
3. Independently of the backup, collect the applicable current denial
   references through the observed coordination barrier. Missing history
   is not an empty list. Replay the corresponding denials on the isolated
   target before measuring access.
4. At that barrier and on that same isolated target, record a denial check
   for each reference and a separate known-allowed probe. An outage that
   denies everyone is not successful recovery. If the barrier moves,
   collect new evidence and repeat. Keep blocked targets unrouted.
5. Hand the evidence to the designated operator for review. The checker
   compares supplied records; it cannot verify their provenance,
   independently hash objects, check cloud binding configuration, attest
   that the barrier is still current, or authorize routing. It neither
   performs restores nor connects to any provider.

D23 (approved recovery timing, backup/retention/support objectives), actual
hosted recovery, current-denial source/provenance and owner sign-off remain
open. This is not edit/restore authorization, a production backup format,
a restore test result, or a policy for retention or decryption.
