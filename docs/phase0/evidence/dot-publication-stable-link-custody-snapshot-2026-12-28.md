# REQ-049 / REQ-050 · stable existing publication link across fictional custody snapshots

Owner #111 8146334049: preserve same stable link across authorized custody changes, original payer history separate. Controller exact two-file test/evidence reservation #8147241390. Main `45c2c98b69cefeb1c7d9f5f2f234011da114f6f7`, 84 open PR file lists completed and no overlap; both new paths absent. Existing alias ledger/current alias observation and custody preflight do not establish a mounted transfer or current guest authority. No alias, domain, redirect, retitling, reuse, custody/transfer, permission/grant, purchase, real identity or publication change. Prior alias #8099183424 and custody preflight D05/D06/D10/D13 authority/retention/route holds remain.

## Existing reader and missing verification

Existing `workers/application/publication.mjs` `d5a71598e5d62f7ac5daf9c42bdd53e5f52f0a00` is unchanged. Its getPublicationStatus performs exact current-owner invitation SELECT, then existing immutable public-id liveKey head and latest publication-job SELECT. Existing publication workerd fixture c1e7e1da and customer journey 1f56fabc demonstrate ordinary same-link republish/recovery; earlier alias/custody candidates do not read two different current-owner snapshots. This new test covers that exact local gap, not a new transfer path.

Two separate fresh SQLite in-memory states use actual application invitation schema `81d07e1f35445a273842526b84d902698741b221` and publication schema `235d6edc4f80cb568e7116ba115fb82ebd459f9a`. Both seeded fictional same invitation ID, immutable public ID, publication revision/generation/expiry, same frozen content metadata, different current owner directly as part of INITIAL seed. No UPDATE or transfer execution. Then SQLite query_only is ON; adapter permits SELECTs only and has NO mutation methods. R2 head is a deliberately inert metadata fixture, asserts actual existing liveKey and has no put/get/body/guest route. No actual artifact/promotion/access or R2 proof is claimed. Current owner IDs are fictional parameters to existing read-only internal reader; no actual identity/authorization layer is replaced or weakened.

- Positive: both their corresponding fictional current-owner reads yield exact same live opaque path, publicId, recorded generation, expiry and pending status. One initial snapshot differs from the other only in owner_id. Former owner in second, subsequent owner in first, and unrelated owner in both denied 404 before any object head, no owner-link privilege inferred from historic custody; current second remains readable normally.
- Negative: existing reader returns no link for missing object, tombstone and expired metadata, rejects mismatched object and known same-generation recovery uncertainty. Query-only, SQL/table snapshots and FK checks unchanged. No actual public guest link navigation or proof of domain/transfer authority beyond current owner status.
- No runtime source, schema, scope, route, alias, publication state or authority changes. Full REQ049/050 business/hosted acceptance remains open.

## Exact local test

```sh
node --test tests/publication-stable-link-custody-snapshot.test.mjs
```

Author Node24.24.0 actual native SQLite in memory, exact existing source via data URL import and exact two schemas via in-memory file-loader because checkout not available, no test assertion replaced. Test stdin syntax exit0. **2/2 PASS**, exit0, process90.335335ms, no failures/skips/cancellations. Positive case37.044469ms, negative33.097575ms. No red product defect claimed: incremental proof of an existing read-only contract. Independent exact peer review and direct test run in an authorized checkout still required before integration. Not native Workerd/D1/R2, actual customer custody, guest access, authority, transfer, deployment or formal acceptance.
