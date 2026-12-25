# Dot wave 2 J · Native pricing scope-aware draft UI

25 December 2026 UTC · source-only candidate · verified base `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. [D04](../owner-2026-12-25.md#d04), [DEV-15](../tickets/DEV-15.md), [editable private pricing](../requirements/editable-price-catalogue-v1.md), SA-08/SA-09 and UX-01. [Coordination reservation #111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8060499796).

## Connected route and reproduced gap

Current `workers/application/index.mjs` already invokes `handleOperatorPricing`. Its exact pricing routes are private catalogue/detail/history at `/admin/pricing/` and POST revision at `/admin/pricing/revise`. Native app-D1 pricing reads and writes use the separate, server-derived proof and current pricing scope. Existing authority still correctly rejects POST under read-only grant.

The baseline actual handler, with a synthetic read-only owner scope, rendered an enabled **Save as new draft** form on detail and “Edit draft” on catalogue; the same enabled editor appeared after edit scope was revoked between catalogue and history reads. These are misleading permission affordances, not a demonstrated unauthorized write. The direct baseline POST denial passed.

Candidate adds only `canEditDrafts` to both scoped read responses, a boolean derived via the *same* existing operator-proof/expiry/session/subject/factor/grant predicate with `pricing.edit`, in the same native app-D1 audited read batch under separate `pricing.read` authority. No scope creation, policy inference, mutation or grant details disclosed. A detail page uses the later history read's capability snapshot; read-only users see explicit read-only status, view/history links and no edit form. An edit grant issued after proof creation remains unavailable until fresh proof. Direct writes still independently enforce current edit authority during their own D1 mutation batch; a stale page is not authority.

## Commercial boundary

The existing 12 reviewed private draft entries include invitation products and Studio plans; native catalogue responses remain INR integer paise, draft-only, not public and checkout-disabled. Tax, hosting, guest access, retention and seat fields stay null where unapproved. Trial is not a payable checkout product. Existing immutable version/operation, original amount/cap and audit guards remain; no price or private seed data was changed. Synthetic revised numbers are test data only, not approved prices, plans, quotas or trial values.

Source verification: production order creation in `workers/application/index.mjs` continues to deny with `live_checkout_not_approved` before order handling; sandbox quote/configuration still requires explicit available price before freeze/order and pins recorded orders for resume. Native private pricing versions are not the checkout price source; no activation action or public price linkage was added. These observations plus the existing offline synthetic quote rehearsal below do **not** establish commercial checkout, provider activation or real historical customer order acceptance. Cashfree remains off.

## Local measured verification

Actual production pricing handler invoked in an isolated synthetic native D1 fixture with injected server-resolved owner/proof and exact existing app auth/TOTP/pricing schema. All unchanged dependency/test/schema copies were verified against their Git blob hashes. Node `v24.24.0`, Miniflare `5.20261210.0`, Better Auth `1.7.30`, Playwright `1.65.1`, scratch-only Chromium 158.0.8127.0 (portable executable). No repository package changes, real identities, real grants or production data.

```sh
node --test tests/operator-pricing-read-scope.workerd.test.mjs
SHUBHAVELE_TEST_CHROMIUM=<local-browser> node --test --test-concurrency=1 tests/operator-pricing.workerd.test.mjs tests/operator-pricing-native-auth.workerd.test.mjs tests/operator-pricing-ui.test.mjs
node --test tests/price-admin-preflight.test.mjs tests/market-offer-drafts.test.mjs
```

- Baseline targeted red: one direct write denial passed; four subtests and their parent failed (1/6 pass), including the reproduced read-only form and revoke-between-reads form, and missing edit capability metadata. 16.21 s.
- Corrected targeted green **6/6 pass, 0 failed/skipped** (five subtests + parent; 11.30 s). Actual handler HTML scope state, current and stale proof vs separately granted edit, edit/replay version and original amount preservation, INR and draft/checkout/unknown-term fields, stale and malformed input, revoke between reads, stale POST denial, read revocation, no extra edit audit/revision upon read.
- Existing native and browser pricing regression **16/16 pass, 0 failed/skipped** (189.57 s sequential runner under concurrent developer workloads). Actual Better Auth synthetic password/TOTP with ISO session expiry and pricing editor; native pricing scope/immutable history/revision race/audit failure/revocation; Chromium protected handler fixture at 320, 360, 390, 768 and 1440px, keyboard edit/loading/saved flow. The browser routes were intercepted locally and Fetch Metadata modeled as in the existing fixture; this is not a public homepage build or hosted owner session.
- Existing offline synthetic market offer and quote rehearsal **16/16 pass, 0 failed/skipped** (9.57 s). Private imported draft cannot quote, malformed/unpriced/unknown offers denied, exact reviewed synthetic revisions, stale/expired quote cannot create/reprice an order, historical original order survives newer fictional revision and retirement. No real or historical price activation.
- Source and focused test `node --check` passed. Exact candidate tested blobs: native pricing `bb8779cb4a13ec06445de605e5b72bbb2d2afb5e`, handler `d2a89373116f5a295ad5f582db5f72623f9f4d99`, test `34257b1a7191ada3d13659314bcf0b225f91805a`.

## Remaining gates and rollback

Independent exact-head review, full application dispatch/build, hosted owner identity/MFA, actual grant enrollment and real production settings/access remain open. UI read-only states are tested through actual handler HTML; the existing five-width browser tests exercise authorized edit, not a separately captured read-only visual approval. No trial team management UI, scope creation, release, payment, provider, migration, grant, shared router/settings, requirements register or production operation. No final price or quota decision inferred. Roll back this isolated source candidate without changing any data or checkout authority. 
