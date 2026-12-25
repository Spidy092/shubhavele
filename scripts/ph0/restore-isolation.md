# Paired offline restore isolation evidence

Scope: DEV-29 (D23), REQ-064, and AT-D04. This gate compares two supplied
evidence envelopes; it does **not** perform a backup, prove resource identity,
connect to a provider, or authorize routing. Use disposable synthetic or
separately authorized isolated recovery metadata only; never submit raw
database dumps, credentials, customer records, or real media.

The existing [restore preflight](./restore-preflight.md) checks a single
product's complete inventory and current-denial replay. It cannot detect
that an independently valid Customer and Studio record reuse a common
database/bucket or a source/target group across products. When both product
stores are in scope, compare their records together:

```sh
node scripts/ph0/restore-isolation.mjs < paired-restore-evidence.json
node --test scripts/ph0/restore-isolation.test.mjs
```

Supply one JSON object with a `restores` array containing exactly one
`customer-invitations` record and one `photo-studio` record, each using the
existing [preflight input](./restore-preflight.md) without modification.

1. Verify all source and isolated destination binding identities and
   group identities against the authoritative inventory. Assign the same
   canonical opaque reference to the same actual resource consistently,
   regardless of its product, binding name or source/target direction.
   Group references and binding references are separate namespaces.
   Different aliases for one provider resource would defeat the comparison;
   an independent reviewer must verify identity and provenance.
2. Independently measure source and destination inventories (including
   empty bindings); record separate, complete current-denial evidence,
   replay and both denied and known-allowed probes per product at the
   observed control barrier.
3. Run the paired checker. It first requires both single-product records
   to pass, then requires the four source/target group references to be
   distinct and all twelve binding references to be distinct. Any
   cross-product source/source, target/target or source/target reuse is
   blocked. Per-product failure reasons have a fixed product prefix.
   Exit 0 with `isolation-evidence-complete` means only that supplied
   evidence agrees; exit 1 means blocked. Codes never echo resource refs.
4. Record the exact source revision and independent operator verification;
   keep any incomplete target isolated. The gate does not replace the
   existing per-product check or the actual recovery rehearsal. Do not route,
   deploy or promote on this result.

The tests create separate disposable SQLite stores and synthetic object
files for both products, measure copied snapshot bytes, replay a newer
fictional grant denial from an independent fixture database and check an
allowed control. They demonstrate that cross-product alias reuse can pass
each existing per-product gate yet fail the paired gate. They do not test
the actual application authorization schema, D1, R2, provider restore,
real media or production RPO/RTO.
