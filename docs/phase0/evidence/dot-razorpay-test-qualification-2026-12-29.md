# Razorpay TEST qualification entry point (local only, 2026-12-29)

This is an engineering rehearsal, **not** merchant activation, live payment readiness, a real charge, or a production configuration. It reuses the current application and two previously authored Workerd suites rather than adding another payment simulator. No source or production migration, Worker mount, browser checkout gate, scheduling or payment policy changes.

## A. No-provider default

From the reviewed checkout (with its pinned lockfile dependencies already installed by the normal reviewed process):

```sh
node --test tests/razorpay-test-qualification.test.mjs
node tools/rehearsal/razorpay-test-qualification.mjs
```

The second command runs exactly the existing `razorpay-customer-route.workerd.test.mjs` and `razorpay-funded-initial-publication.workerd.test.mjs` with a minimal child environment, without inherited secrets or remote configuration. The original fixtures use trusted `createApp({razorpayTestFetcher})`, HTTPS loopback, fictional single-merchant responses and a deny-egress service, disposable D1/R2 and captured fictional verification mail. The injected fixture handles the exact expected Razorpay endpoints. Nothing calls the actual provider. This is not an OS-level network sandbox; use the reviewed fixtures, never substitute a real network adapter. The wrapper does not install anything. A new, failed, skipped or unavailable test must not be reported as passed.

Record separately: no transport/default gate rejects checkout; owner/account and frozen revision restrictions; wrong host, offer, callback, and pending payment denial; synthetic capture only after independently observed exact order/payment facts; one capture, entitlement/job only; local pinned render and guest GET/HEAD/conditional response; no publication for invalid or pending orders; actual outbound call count zero. The existing synthetic publication test uses **fictional** 30-day hosting and 12345 paisa; these are not product terms.

## B. Owner-mediated input shape check (still no provider calls)

The operator obtains the TEST-only key pair from the independently verified correct merchant dashboard, after explicitly checking the dashboard's Test Mode. Official references: [Razorpay sandbox setup](https://razorpay.com/docs/api/sandbox-setup/) and [web integration steps](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/). The operator independently verifies merchant identity, Test Mode and key custody. Key prefix alone is not proof of identity, valid credentials, capture or provider activation.

Use a private local process environment/approved secret store; no keys in source, GitHub, CI, chats, shared terminal history, URLs, or output. Do not add live credentials or copy them from a real deployment. The shape-only utility uses the same existing application readiness helper with an unusable fetcher and prints only status and missing variable **names** (not values or error details):

```sh
node tools/rehearsal/razorpay-test-qualification.mjs --check-input-shape
```

Required inputs by name:
- `APP_ENV=development`, `AUTH_LOCAL_DEV=true`, canonical HTTPS loopback `APP_ORIGIN` (localhost or 127.0.0.1 only).
- `PAYMENT_TEST_PROVIDER=razorpay`, `RAZORPAY_TEST_ENABLED=true`.
- `RAZORPAY_TEST_MERCHANT_REF` (single independently verified test binding), `RAZORPAY_TEST_KEY_ID` (TEST prefix only), `RAZORPAY_TEST_KEY_SECRET`.
- `PAYMENT_PRICE_PAISA`, `TEST_HOSTING_OFFER`, `RAZORPAY_TEST_OFFER_KEY` (exact existing synthetic server quote only).

The current helper parses the legacy `{version,days}` TEST offer and its derived key, not 12 calendar months starting at successful publication. **Do not translate any real selling price, tax terms or calendar-month offer to this fixture.** If those terms are needed, stop and use the reviewed new commercial contract and integration; it is not activated by this utility. The owner shape check's `providerVerified` is always false, even when `status` says `shape-valid-only`. Clear the private inputs after use. No actual credentials are supplied to the synthetic command.

## C. Separate remaining controlled qualification (not performed here)

Controller verifies exact test merchant/account and explicitly approved isolated target. Before any network-capable qualification, independently review the intended adapter/secret boundaries, optional TEST schema in a fresh disposable database, immutable test offer/merchant/order/revision binding, and exact endpoint allowlist. The provider's canonical API base is shared by test/live credentials: only Test Mode keys and the explicitly verified merchant may be used; never switch to live keys. The existing transport is hard-pinned to `https://api.razorpay.com/v1/`, redirect error, bounded responses and explicit injected fetcher; no default real fetch fallback. Exact allowed operations in the existing transport are create/list order, retrieve known order and its payments, and retrieve known payment. No actual provider observation or transaction should be attempted by this rehearsal utility.

Only after controller approves a separate real TEST adapter and target: run the authorized synthetic invitation journey, create a test order for its exact server-approved fixture; owner operates provider Test Mode UI, then verify callback signature **and independently observed captured order/payment** in the existing guarded application. Verify pending/failure don't grant or publish; do not use real money or actual customer data. Repeat local publication/guest after capture in isolated storage, verify source revision and expiry semantics, and record redacted receipts (status, counts, target) with no secrets, raw callback credentials, personal data, or real payment. Test Mode verification cannot certify production or approve actual checkout/deployment.

Current default app has no injected Razorpay fetcher and the guard rejects hosted/non-loopback configuration. Scheduler fanout and shared implementation remain controller-held, as do actual paid entitlement/publication, merchant verification, protected route/production migration, real commercial pricing, deployment and actual customer acceptance. No change to those holds.

## Evidence

Author source is limited to this document, qualification entry point and its three unit/CLI safety tests. Prior exact separate native suites were verified historically; this candidate is not independently rerun at authoring. Independent review should run both commands above with pinned dependencies and actual Workerd; report current exact run ID and passes/failures. No real-provider or hosted operation is performed.
