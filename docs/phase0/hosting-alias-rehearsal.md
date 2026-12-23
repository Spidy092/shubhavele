# Hosting alias ledger: private integration rehearsal

REQ-049 / REQ-050, partial dependency only. Source baseline `66690ebb050dd7a812a0b4b3dc53163c1a29e5c7`. The existing application and delivery Worker still use opaque `/i/:publicId/` addresses; nothing in this change replaces, advertises, redirects, buys or publishes them. **Do not apply the rehearsal schema to a hosted application.** No frontend change.

## Behavior and boundary

An isolated disposable D1 schema and a Worker-compatible library reserve a label against a stable existing-shaped site identifier. Upstream code must first establish authoritative identity, entitlement and ownership, and map the correct hostname to its namespace. The library doesn't authenticate anyone. A reservation receipt is not a payment receipt, public URL or proof of publication.

1. A trusted rehearsal caller must explicitly configure the namespace, version, allowed syntax and lengths, reserved list, rename behavior and retirement behavior. Unsupported/malformed policy is rejected. There is no bundled policy or default reserved list. An empty list must be explicit. The technical limits of this adapter are ASCII labels of 1–63 characters and up to 1,024 exclusions; additional syntaxes/terms need separate implementations. A namespace's policy is immutable in this slice. Repeating equivalent policy is harmless; conflicting configuration cannot replace it.
2. Supply the namespace, exact policy version, stable site ID, request key and expected revision for each claim, rename or retirement. A successful command stores one immutable history row via one conditional INSERT. An exact repeat returns the original receipt, not a new current-state promise. Conflicts and stale commands do not disclose another site's identity or modify the ledger.
3. For the explicitly selected redirect profile, earlier names resolve one hop to the latest canonical label, not an arbitrary URL. Retirement makes all names unavailable; in this rehearsal the only supported reuse policy is an explicit `hold-no-reuse`. No customer retention term has been chosen. Unknown policies never authorize a mutation. No photo, payment or invitation data is stored.
4. After submit/connection uncertainty, retry the **same** command and request ID. Query current status separately: a historical receipt does not mean the site is currently published or even that the alias is still active. Lookup must not serve guest content unless the independent delivery layer verifies a live publication. No guest route is introduced here.

## Verification

Run on Node 24 with the repository-pinned Miniflare installed:

```sh
node --test tests/hosting-alias-ledger.test.mjs tests/hosting-alias-ledger.workerd.test.mjs
```

The native suite uses disposable on-disk/in-memory SQLite and two synchronized writer threads with independent connections. The workerd test uses Cloudflare's local D1 binding, independent Worker calls and two simultaneous competing claims. Fixtures, namespace and names are synthetic. No hosted resource, accounts, payment, external call or actual redirect is tested.

For integration, obtain D05/D06/D10 decisions **first**: namespace/hostname and protected names, syntax, who may allocate or rename and when, supported redirects/expiry, deletion/retention and owner transfer. Records must have an operational retention/migration plan before any real data is recorded. An approved shared migration, authorization, URL routing, coexistence with existing paid links, independent review, field/hosted evidence and requirement-level acceptance are all still open. Rollback: with no deployed route, binding or migration, remove the module and dispose of only its dedicated synthetic database. Never delete real link history to recover from a failed command.

## Source checks, 2026-12-23

- [Cloudflare D1 Database API](https://developers.cloudflare.com/d1/worker-api/d1-database/): bound statements, transactional batch and primary-first session. This avoids SQL transaction-control statements on the D1 binding. Local emulator verification is not a multi-region SLA.
- [SQLite transaction behavior](https://www.sqlite.org/lang_transaction.html): multiple readers and one writer; check competing writers against an actual shared disposable file, not independent in-memory mock maps.
- Existing `workers/application/publication.mjs`, `workers/delivery/index.mjs`, `docs/phase0/tickets/REQ-049.md`, `REQ-050.md`, and `docs/phase0/registers/decisions.csv`. No new production package, provider cost, service or commercial policy introduced. Native Node SQLite is test-only; the Miniflare version is already pinned in the project.
