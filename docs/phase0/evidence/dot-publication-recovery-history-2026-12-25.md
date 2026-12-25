# Publication recovery and owner delivery-status continuity — synthetic evidence

Date: 2026-12-25. Lane L, independently scoped under cross-team issue #111. Tested main snapshot `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`; original publication module blob `af943e4cad74237e28e4c4a42127c307329bb1b7`; final module `39b895e46bc5b4a1aca15ce254d04777cefe7f9f`; final new tests `2ec4d8650fb8b9cf491871265e6f2fb765abe4a1`. The existing guest delivery module and routes remain unchanged. Partial engineering evidence for REQ-049–051, 053 and 088 / UX-01.D / CU-30–32, not formal acceptance. Agent 1's publication/delivery work queue and other controlling owner decisions remain authoritative.

## Changes and causal regression evidence

* A leased same-generation retry could mark a job done using only the self-consistency of current R2 representation, even without matching immutable history. Before the change, two new cases failed in the direct five-case native suite (3 passed): different self-consistent bytes and absent archive both completed instead of retrying. Recovery now requires a verified archive with the exact identity and digest of the live representation. Missing or conflicting history records the corresponding retry error using existing backoff; no second rendering, overwrite or deletion of current bytes. Ordinary exact-history lost acknowledgement and newer tombstone precedence remain valid.
* Restored D1 could claim a conflicting standalone `publication_live.public_id` because existing reconciliation did not select it. Both new mismatch cases failed against the original module (0/2), including attempted silent remapping to a newer R2 tombstone. Reconciliation now rejects the mismatch with `restore-public-id-mismatch` before writing the observation. The correct older mapping still reconciles to newer same-ID R2 denial. Queue gates inherit this check.
* In the intermediate two-guard implementation, the existing owner status and permanent QR routes still returned 200 after the same current generation was held for missing/conflicting history (0/2 route-level cases, 73.45s). The final status helper returns non-disclosing 409 `publication-recovery-unverified` only for a current visible, nonexpired live representation and matching latest retry generation with either exact history error. Existing route/status and QR callers need no change. Ordinary generic acknowledgement loss is not blocked; newer authorized withdrawal supersedes the held live generation and yields unpublished owner status and QR404. Independent guest bytes do not change.

## Reproduction

Focused exact-source fixture: Node 24.24.0, native Miniflare/workerd 5.20261210.0, actual production publication module, existing application entry and guest delivery module, six actual D1 migration files, isolated synthetic D1 and R2. Route cases use the existing `createApp` verified-owner test adapter. The connected fixture included 45 exact baseline source/support files. The temporary dependency manifest was derived from repository root lock blob `7d0ea766868447205925898ca2dcd6b8c37f4f70`; all 55 installed dependency paths checked against its exact versions and integrities (including Better Auth 1.7.30, Kysely 0.29.9, jose 6.3.1, uqr 0.1.3 and esbuild 0.28.2). No full checkout or root dependency installation is claimed.

Final exact candidate command:

```sh
node --test --test-concurrency=1 tests/publication-recovery-history.workerd.test.mjs tests/publication.test.mjs tests/at-b04-publication-snapshot-promotion.workerd.test.mjs tests/at-b06-direct-publication-fence.workerd.test.mjs
```

56 passed, 0 failed, 0 skipped (151.25 seconds): nine new native regression cases and 47 existing adjacent cases. The existing AT-B04 and AT-B06 native cases preserve known-good delivered A during failed updates, select frozen B rather than private C, reject stale CAS over newer publication/unpublication, and withhold stale delivery on final entitlement failure. Existing pure tests additionally cover owner/revision/entitlement and idempotency, expiry HEAD/Range/conditional requests, disk restoration and 29 v1 static no-RSVP template representations. The nine new tests cover exact normal archive/live promotion; exact lost acknowledgement; self-consistent changed bytes; missing archive; superseding tombstone; same-generation D1 mapping and queue rejection; mismatch with newer tombstone and legitimate reconciliation; and the two actual status/QR cases.

Intermediate two-guard candidate (before owner-status guard), separately passed 8/8 native direct cases including unchanged `tests/publication.workerd.test.mjs` (64.36s) and 47/47 adjacent publication/promotion/fence cases (55.91s). Additionally:

```sh
node --test --test-concurrency=1 tests/paid-original-photo-restore.workerd.test.mjs tests/paid-publication-queue-progress.workerd.test.mjs tests/at-c03-payment-delivery-publication-replay.workerd.test.mjs
```

3 passed, 0 failed/skipped (155.02s), **before** the final status guard. This is separate evidence for exact original-photo recovery, queue backoff fairness and synthetic payment replay, not part of final 56 or a claim that consent/license revocations are handled.

## Boundaries

No guest per-request digest verification or policy change; potentially conflicting stored bytes may still be delivered, including before recovery detects the mismatch. Status only stops owner certification and permanent QR when the recorded retry establishes uncertainty. Missing historical archive on a legacy interrupted job remains unresolved under the existing retry policy; no synthesis, manual repair policy or change to already-completed legacy records. Matching compromised history and live bytes cannot establish independent provenance. The additional archive read is confined to same-generation retry; performance and cost are not measured. Existing restore procedures require paused writers; no new cross-service atomicity guarantee. Current application eligibility checks lease/generation/entitlement/expiry, not an independent privacy, custody, approval or asset-rights/consent revocation system.

Only three lane-reserved paths are changed; no router/editor, default guest-delivery, migrations, schema, provider operations, feature flags, shared register, or live service/config changes. All test identities, assets, payments and bindings are synthetic local; no production recovery, actual cloud backup, DNS, Cashfree, paid resources, formal requirement closure or deployment demonstrated. Whole-repository check/build and formal AT acceptance are separate controller work.
