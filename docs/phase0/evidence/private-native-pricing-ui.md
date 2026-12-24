# Protected pricing UI — same-D1 route integration (supersedes previous proposal)

See [corrected same-D1 pricing catalogue](private-native-pricing-catalogue.md). Prior private service-binding proposal must not be integrated. No deployment or scope created.

## Integration patch proposal (not applied)

1. In `workers/application/index.mjs`, import `handleOperatorPricing` from `./operator-pricing.mjs`. After existing host fences and before `handleSuperAdmin(request,env,resolveIdentity)`:

```js
const priceResponse = await handleOperatorPricing(request,env,resolveIdentity);
if (priceResponse) return priceResponse;
```

   No change to operator-access Worker or service binding is required or permitted for pricing. Pricing data, scopes and audit are in the same app D1 as actual native proof, with conditional authority checks in each D1 statement. The existing `getIdentity` and actual native-proof resolver are used by production export. Only local tests use a synthetic proof callback. Exact paths: GET/HEAD /admin/pricing[/] catalogue or optional offer/history cursor, POST /admin/pricing/revise. The app rejects wrong owner/identity, disabled mode, inconsistent origin, missing or cross/sibling-site Fetch Metadata on reads, prefetch and unknown form fields. Same-origin referrer policy lets native form post send canonical Origin without external referrer disclosure.
2. After independent review and authorized scope activation, a native admin link to /admin/pricing/ is appropriate; never public or customer nav. App config requires `SUPER_ADMIN_ENABLED=true`, `OPERATOR_MFA_MODE=native-owner`, `OPERATOR_TOTP_ENABLED=true`, correct immutable `OPERATOR_TOTP_OWNER_ID` and `OPERATOR_PRICING_UI_ENABLED=true`. Apply optional app-D1 pricing migration after native enrollment migration, backup/check prerequisites, independently grant exact owner `pricing.read` and `pricing.edit` in app D1 before issuing fresh proof. No broader grant, legacy MFA, operator-access edit, real prices or Cashfree activation. Owner grant and hosted checks remain separately authorized.
3. Rendered forms edit draft amount and supported previously agreed cap types using exact minor units and decimal GB conversion. A private draft is never a published offer or purchased term. Unknown terms shown as "Not approved", free trial remains zero, prior history immutable. Stale edits receive 409 with open-latest option; exact retry operation is safe; if assurance expires, user must verify again and check history. Loading state works with progressive JS and the form also functions without JS.
4. Run new native D1 suite, browser suite, and adjacent actual native MFA tests after integration; confirm actual hosted owner authorization and all scoped denial/revocation, browser Fetch Metadata, private response headers/history, no checkout or public endpoint. Rollback via app UI flag off, revoke scopes, preserve append-only draft/audit records.

## Local result

Combined 15 tests passed, including database race regression and responsive browser at 320, 360, 390, 768, 1440, exact keyboard save/history and loading state. In CDP fixture transport, same-origin Fetch Metadata is explicitly modeled because route interception omits that browser metadata; separate request tests cover cross-site, sibling, absent and prefetch before any privileged work. No external requests or page errors. Chromium default from Playwright; local run used SHUBHAVELE_TEST_CHROMIUM=/tmp/chromium. Synthetic browser/receipt fixtures, not hosted or real owner enrollment. Independent re-review required.

Actual Better Auth D1 stores TEXT ISO session timestamps. Native pricing authority now parses them by SQLite unixepoch(...,'subsec') rather than an integer-only check. The dedicated `tests/operator-pricing-native-auth.workerd.test.mjs` passed with the production resolver and the actual library password/TOTP path in disposable D1, including successful pricing UI revision and sign-out denial. The 15 combined pricing/browser tests also rerun green; no hosted acceptance.
