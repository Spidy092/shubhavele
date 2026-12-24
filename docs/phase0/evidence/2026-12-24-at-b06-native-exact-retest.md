# Independent native acceptance evidence: AT-B06 and adjacent customer assertions

Date: 2026-12-24 UTC. Baseline: `2ec7219dbf07be60a86adcabbae2157ed975151e`. Test-only extension: `0f39ae8a20ac0419ac75caeb1d429c951ba36955`. This is **local partial evidence, not formal scenario acceptance**. No production files or tracker statuses were changed. No provider or live routes accessed; fixture identifiers/payment records are synthetic.

## Exact source and execution

66 source/config/template/test blobs from the exact baseline Git tree were materialized in a separate temporary directory, each verified against its Git blob SHA (27 reused from locally available exact bytes, 39 fetched by pinned commit). Dependencies reused from an isolated local independent review environment: Node 24.24.0, Better Auth 1.7.30, jose 6.3.1, zod 4.6.7, uqr 0.1.3, esbuild 0.28.2, Miniflare 5.20261210.0. Native Workerd/Miniflare uses disposable D1/R2 and an in-process checkout provider fixture. No browser or remote provider credentials required.

| Relevant input | Exact baseline Git blob |
|---|---|
| tests/at-b06-direct-publication-fence.workerd.test.mjs | b97e01a49a9fceadb09efab7473135378e09f140 |
| tests/customer-invitations.test.mjs | 79c1a28291978a78943a9984babc7fa78d576d41 |
| tests/template-required-title.workerd.test.mjs | 15885957f5bf84cb5b176f0b049dd52c7236f2cb |
| tests/owner-media-replacement.workerd.test.mjs | bbaf3625179bf6baa9453459a4d1d578ad18cebc |
| tests/fixtures/checkout-provider.workerd.mjs | 7b69269d5a8483c91c90e3d9507b7ef9ab1da3c7 |
| Delivery Worker source | a88a57f2c60ea1be53645a09cfa1788e64caf425 |

Test extension output blob: `043c06de627a5467a6f7a7ac80e301cbfd7bdf1f`.

Reproduce with pinned dependencies and an isolated HOME/cache/temp directory (not a production deployment):

```sh
export HOME="$PWD/.home" XDG_CONFIG_HOME="$PWD/.config" TMPDIR="$PWD/.tmp" WRANGLER_SEND_METRICS=false
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$TMPDIR"
node --test --test-concurrency=1 tests/at-b06-direct-publication-fence.workerd.test.mjs tests/customer-invitations.test.mjs tests/template-required-title.workerd.test.mjs tests/owner-media-replacement.workerd.test.mjs
```

Baseline: **11 passed, 0 failed/skipped/cancelled**, 9.023s. SHA256 stdout: d14fdef9e2abe0ce6ddc11ec918947a952cdd7064b5d85eb0079479746b0c0e1.
After extension: **12 passed, 0 failed/skipped/cancelled**, 10.176s. SHA256 stdout: 06b6ab12c02e8f11ad0ca3f1d800235889bc6f11e3d29526df687420e6091707.
An initial extended test run failed only because its new assertion compared an HTTP quoted ETag with an unquoted storage ETag; corrected to compare `httpEtag`, then the full combined run passed. This was a test assertion defect, not a production fix.

## Covered and not covered

- **AT-B06:** after publishing A, pause the stale B operation immediately before the conditional live R2 PUT, without expiring its lease. Later generation 3 wins either by unpublishing (guest GET/HEAD with old ETag return 404/no-store) or by publishing distinct draft D (guest GET with old ETag returns exact winning HTML and ETag). Then release B: exactly one conditional rejection, zero stale PUTs, B marked superseded, prior winning live object unchanged. A subsequently selected C reaches immutable history; remove its entitlement only in the disposable D1 fixture, resume, and verify no live attempts, retry with entitlement-required, restore fixture entitlement, and confirm provider/order/capture records unchanged.
- **AT-A02/A04/A08/D03:** tests cover pinned template IDs, invalid dates/times/maps/section types, escaping, explicit personal data, disabled sections excluded from guest markup/media, stable/orderable visible ceremony IDs, same-owner media replacement without stale writes or frozen preview mutation, incomplete private title drafts without changing published Naadu/Woodland snapshots. This does not establish full browser/keyboard UX, every template's visual parity, sample-confirmation/policy behavior, metadata deletion or full hosted journey.
- **Open AT-B06 gap:** current owner application API exposes publish/unpublish and publication status, not a rollback or suspend operation. Do not treat removal of fixture entitlement as a refund, suspension, rollback or admin action. Actual owner/platform rollback and suspension paths, policy-dependent lifetime and payment effects, hosted/browser verification and formal review remain outstanding.

No scenario register or requirement acceptance changes; historical register remains separate. No new business decision inferred.

## Executed stdout (extended run)

```
✔ direct owner native publication: newer unpublish wins a late CAS and final entitlement read can stop a selected revision (2650.318599ms)
✔ direct owner native publication: newer publish wins a late CAS and final entitlement read can stop a selected revision (1841.081594ms)
✔ customer registry covers every catalogue theme and none of the separate demo-only routes (28.275269ms)
✔ invalid template IDs, changes to pinned IDs, dates, times, maps, and section types fail closed (1.304533ms)
✔ only explicit customer data appears, with untrusted text and attributes escaped (0.738553ms)
✔ disabled sections are retained in a draft and remain absent from rendered content and guest media IDs (0.600273ms)
✔ built-ins, custom text and image sections render; unsupported media paths are omitted (1.81605ms)
✔ limits and the private-only untitled renderer option (0.381394ms)
✔ the record sleeve accepts only the draft cover and links to readable details (0.470992ms)
✔ Naadu stores each ceremony with its stable ID and named zone; guest markup only contains visible rows in order (6.651927ms)
✔ same-owner sessions replace private media without stale saves or changes to a frozen preview (1720.907612ms)
✔ required titles allow incomplete private saves without freezing or changing a published Naadu or Woodland v1 snapshot (2297.053144ms)
ℹ tests 12
ℹ suites 0
ℹ pass 12
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10175.831227

```
