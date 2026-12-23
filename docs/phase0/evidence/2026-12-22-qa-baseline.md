# Shubhavele Agent 6 QA baseline

Pinned review ref: `3676b81d0bd40867f8839e1fc2b1f3a0a5ef62ed` (`review/shubhavele-foundation`). Source blobs: scenarios `579ca5ef5996383cb68366d122431dc483f1fc2a`; execution `432d21b98570466a7cf120e00ac979e0b406d330`. Independently parsed both registers: same 129 unique IDs, 65 AT + 64 LP. Every scenario in both registers says **Not run**; execution has no build, device, fixture or evidence values. Official source registers were not changed.

[The per-row crosswalk](2026-12-22-qa-evidence-crosswalk.csv) is planning/inventory, **not execution**. A direct subset means an existing runnable local fixture can check at least one checkpoint, not that the row passed. An analogue is a related local test on an adjacent surface and cannot clear the row. “No mapped” means none located in the reviewed runner/suite/evidence sources, not a claim that no product code exists. Optional cases remain conditional until explicitly approved.

| Group | Scenario rows | Direct local fixture subset | Related local analogue only | No mapped local fixture |
| --- | ---: | ---: | ---: | ---: |
| AT acceptance | 65 | 36 | 12 | 17 |
| LP field | 64 | 29 | 6 | 29 |
| Total | 129 | 65 | 18 | 46 |

## Fixture key legend

- `catalogue`: `tests/per-template-layouts.spec.ts`, `tests/mobile-name-spacing.spec.ts`, `tests/naadu-mobile-opening.spec.ts`, `tests/little-moon-details-access.spec.ts`, `tests/midnight-groove.spec.ts`; actual compiled catalogue slices, not per-design guest-first payment parity.
- `editor`: `tests/customer-invitations.test.mjs`, `tests/customer-renderer-browser.mjs`, `tests/studio-section-{duplicate,reorder,undo}.spec.ts`, `tests/studio-save-retry.spec.ts`, `tests/studio-draft-reload-race.spec.ts`; exact local controls and state boundaries, not a complete mobile/editor/browser matrix.
- `manifest`: `tests/template-manifest-proposal.test.mjs`, `tests/template-version.test.mjs`, `tests/woodland-birthday-parity.test.mjs`; proposal and narrow runtime comparisons, not all designs enabled or licensed.
- `calendar`: compiled wedding/specialized calendars and the separately verified three-demo non-wedding candidate. The second was verified separately and is documented in [native demo calendar evidence](2026-12-22-native-demo-calendars.md).
- `customer-journey`: `tests/customer-journey.workerd.mjs`, `tests/catalogue-owner-browser.test.mjs`, `tests/owner-editor-deep-links.browser.test.mjs`; clean local signed-in/guest state with synthetic email and payment.
- `checkout`: `tests/payment-sandbox.test.mjs`, `tests/customer-journey.workerd.mjs`; simulated Cashfree only, not actual TEST provider account.
- `publication`: `tests/publication.test.mjs`, `tests/publication.workerd.test.mjs`; local idempotency, stable URL, recovery and expiry, not hosted publication/refund/rights acceptance.
- `identity`: `tests/auth-workerd.integration.mjs`, `tests/studio-auth-boundary.workerd.test.mjs`, `tests/studio-context.workerd.test.mjs`, `studio-source/service/tests/tenant-workerd.test.mjs`; synthetic users and partitions only.
- `studio-desk`: `studio-source/service/tests/{staff-browser.cjs,private-review.test.mjs,desk-export.test.mjs}`; local staff/client proof workflow, not Live Photos guest search/grants or Studio storefront.
- `approval`: `tests/{approval-boundaries,studio-album-pin,studio-album-layout}.workerd.test.mjs`; separate approval boundaries and opt-in album fixture, not hosted closed-loop authorization or print commissioning.
- `capture`: `studio-source/capture/tests/{local-capture-journal,completed-folder-drop,interrupted-candidate,local-disk-preflight}.test.mjs`; independent local references, restart, low disk and partial candidate checks, not certified camera intake.
- `receipt`: `studio-source/capture/tests/receipt-reconciliation.test.mjs`; synthetic producer/receipt accounting and scoped totals, not native authoritative device/host receipt acceptance.
- `processor`: `studio-source/processing/tests/{durable-ledger,processor-evidence}.test.mjs`; opaque profiles/generations and competing lease/switch/AI-off gates only; no biometric samples, no model evaluation, no actual guest search.
- `restore`: `scripts/ph0/{restore-preflight,restore-inventory}.test.mjs` and disk restore case in `tests/publication.test.mjs`; disposable backup inventory and current-denial evidence, not hosted disaster recovery.
- `delivery`: `tests/delivery-local-portability.test.mjs` and the separate independent synthetic dual-binding Workerd probe described below; route/portability evidence only.
- `save-race-candidate`: [exact-save D1 evidence](2026-12-22-exact-draft-save-acknowledgement.md); normalized same-owner save acknowledgement and stale/foreign boundaries, not cross-device end-user acceptance.
- `browser-preflight`: `scripts/ph0/browser-preflight.mjs`; diagnostic for executable availability only, not performance or device support.

## Independently rerun at the pinned revision

Source closure downloaded via GitHub and verified against Git object IDs before execution. Node v24.24.0; no dependencies or browsers installed for this review.

1. `node --test --test-concurrency=1 scripts/ph0/restore-preflight.test.mjs scripts/ph0/restore-inventory.test.mjs tests/delivery-local-portability.test.mjs scripts/ph0/browser-preflight.test.mjs`: **20 passed**, 0 skipped, 0 failed in 6.47s. First attempt was 19/20 because the partial runner omitted the pinned Wrangler manifest; the same command passed with that file added.
2. Standalone independent native probe (not a checked-in runner, SHA-256 `30049c6f222581dbc07d93b150fae7a55c68df861c6ab76ce5a0331cd73a0704`) with the exact delivery Worker and its documented compatibility date, Miniflare/Workerd, two isolated native R2 stores, four synthetic objects, no app/auth binding. On the same unsigned `/i/:publicId` URL: source → copied/recovery → source each served the same bytes and metadata; GET 200, HEAD 200 with no body, conditional 304; withdrawn/expired/private remained 404/no-store even with a conditional header. All three phases passed. Native local stores are not hosted R2, a cross-provider migration, a D1 operational restore, or release approval.
3. `PLAYWRIGHT_CHROMIUM_EXECUTABLE="$CHROMIUM" CHROME_BINARY="$CHROMIUM" node scripts/ph0/browser-preflight.mjs`: exit **1**. Existing Chromium 141.0.7390.0 binary present for five lanes but required Playwright 1.65.1 Firefox 159.0 `firefox-1572` and WebKit 27.2 `webkit-2388` executables are absent. Mandatory full-run lanes cannot be silently dropped. Chromium presence is not an engine/device accessibility or performance conclusion.
4. `bash scripts/ph0/phase8-local.sh --plan` returned the candidate command list only. It was not counted as verification. The GitHub run query showed zero **push-triggered** Actions runs for the pinned commit; the repo's Phase 0 workflow triggers on PR/manual and runs the quick offline subset only. That query alone does not disprove other trigger evidence or branch protections.

5. `node --test --test-concurrency=1 tests/draft-save-acknowledgement.workerd.test.mjs`: the independent exact staged candidate rerun was **1 passed**, no skips, in 23.8s including setup. The first partial copy omitted its existing Woodland helper; the exact test passed after restoring that module. Native local D1 returned the full normalized v2 acknowledgement for the first authorized save while v3 stayed current, then rejected stale 409 and unrelated-owner 404. No hosted sessions or multi-device sign-off.

## Independent release gates still open

- Clean full-checkout CI and independent rerun with pre-provisioned browsers; physical low-end and Safari devices, keyboard/screen readers, agreed D23 budgets and measured p50/p95 under documented upload/search/download competition. Do not reuse the current Chromium override as a cross-browser substitute.
- Approved hosted identity/mail and Google only if enabled; actual Cashfree **TEST** SDK return/callback and verified publishing retry/republish, freeze/paid guest parity across launch categories and real isolated runtime bindings. No live money.
- Hosted backup/restore with separate copies, fresh independent authorizations/denials, current grants, incident handoff and approved rollback. Local Workerd portability cannot certify those.
- Studio/album real cross-device consent/access and print proof, qualified camera/device producer/network, actual authoritative receipts and low-disk/outage reconciliation. Do not infer a Photo Studio billing/activation or Live Photos feature from adjacent demo tests.
- Qualified Live Photos capabilities, rights/consent and suitable independently approved model/accuracy and operating cost evidence; keep disabled features gated. No biometric data or cloud provider work was used here.

This additive evidence does not change application code, register status, hosting, payment, permissions, or release policy.

## Review tip continuity

The review branch advanced while this inventory was prepared. GitHub compared the native delivery, restore and preflight source closure through `54196541b510a8d8a464148e20410bdff2287285` without changes to those inputs. Both acceptance register blobs also matched at review commit `c975e8ea380c61625f6285609619cbdb0d2f59b4` (the exact draft save acknowledgement). Newly pushed evidence for the three static calendar files, Private Woodland's frozen owner preview, out-of-order receipt accounting, private proof link focus and approved gallery manifest add scoped local checks only, not an execution result. The private-owner Woodland seam lacks public/shared/paid parity and rights sign-off. These deltas do not change the crosswalk's classification totals or turn any of the 129 existing rows into a pass.
