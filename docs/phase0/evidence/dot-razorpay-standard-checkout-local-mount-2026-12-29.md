# Owner-local Razorpay Standard Checkout TEST mount

29 December 2026. Explicitly invoked **local only** engineering mount; no deployment, real payment, live credentials, live data, actual PAID publication or external user. Existing production and default Worker remain untouched. The user selected Razorpay Test Mode; actual account/merchant qualification is separate and not asserted by this build.

## Implementation and evidence boundary
Razorpay [official Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) requires server-created order, checkout order linkage, server signature verification and separately verified payment status. [Cloudflare Miniflare local development guidance](https://developers.cloudflare.com/workers/testing/miniflare/get-started/) documents local HTTPS serving and custom service bindings. Reuse the existing actual application, integer INR quote, callback signature and independent captured-payment verification, rather than creating duplicate checkout logic. Existing `tests/razorpay-standard-checkout-mounted.browser.mjs` covers modal cancellation, failure, wrong proof, replay and UI scope. Existing joined `tests/naadu-formal-v8-razorpay-legacy-regression.browser.mjs` covers actual compiled Customer and native synthetic create/capture/dismiss/resume. These are historical receipts; run current exact source separately. #543 covers native current fixture runner and owner input shape only.

This mount starts a disposable local Worker using Miniflare's native D1/R2 emulation, on HTTPS loopback only. It applies the existing ordinary and optional TEST schema to fresh storage, then creates and internally verifies one fictional local account via captured email. The local shell serves reviewed static output, exact copied checkout/studio JS, and same-origin existing application API for its narrow owner journey. No guest delivery Worker, public paid URL, scheduler, webhook, external mail, real backend or production binding. Any local synthetic capture or actual provider **Test Mode** capture, in a separately owner-run test, only updates disposable local records; no production entitlement. Publication job stays queued; no public route or processor is exposed.

The app's injected provider service is exact host/method/path checked (create order with exact server price, recover by receipt, read known order/payment and payment list only), enforces TEST prefix and the same private key pair, rejects redirect, forwards no browser or local auth headers. Default missing transport performs no calls. Real network only in the explicit owner-invoked TEST command; no automated test enables it. Existing application gate additionally requires development/local auth/loopback HTTPS. No SDK package required; current app's existing Standard Checkout client loads the official script when the guarded order is created.

## Run synthetic cases first
Use a fresh, reviewed current checkout, not the owner's older dirty working copies. Install only the reviewed locked dependencies via normal approved dependency setup. Run:
```sh
node --test tests/razorpay-standard-checkout-local-mount.test.mjs
node --test tests/razorpay-test-checkout.client.test.mjs
node tools/rehearsal/razorpay-test-qualification.mjs
```
The first test includes the actual Worker entry and disposable D1/R2 with a synthetic provider service and minimal static route fixture (actual copied JS). It is not an actual Chromium run; separately exercise the existing standard mounted and joined native/Chromium suites with the current compiled build and reviewed installed local Chromium. Never claim current tests passed until receipts exist.

## Owner-only manual TEST after independent review
Keep the pasted old credentials invalidated/rotated; only the owner obtains the replacement pair from the correct verified Razorpay merchant in **Test Mode**. Never paste them into chat, terminal command arguments/history, code, source control, CI, public URLs or logs. In a private local process environment or approved secret store provide these names, not values:
- `RAZORPAY_TEST_MERCHANT_REF`, `RAZORPAY_TEST_KEY_ID` (TEST prefix), `RAZORPAY_TEST_KEY_SECRET`.
- `PAYMENT_PRICE_PAISA`, `TEST_HOSTING_OFFER`, `RAZORPAY_TEST_OFFER_KEY` for an explicitly synthetic fixed INR whole-paise fixture matching the existing legacy TEST-only days contract. Do not map the actual sale amount, tax/renewal or 12 calendar months from first publication to this legacy fixture.
- `LOCAL_TEST_OWNER_PASSWORD` (new fictional account password, private and distinct from the actual customer or merchant).
- `RAZORPAY_STATIC_DIST` (reviewed current compiled local output directory), `LOCAL_TEST_TLS_KEY_PATH`, `LOCAL_TEST_TLS_CERT_PATH` (trusted loopback TLS certificate for 127.0.0.1; private key stays local and out of source). Never disable TLS verification globally.

The actual process uses fixed `https://127.0.0.1:8788`, no external listening, no production deployment, no persistent database:
```sh
node tools/rehearsal/razorpay-standard-checkout-local-mount.mjs --owner-test-provider
```
The explicit mode starts real Test provider capability. **This command has not been run by the author.** Only the owner runs it locally after independent mount review and verification of the new keys/merchant. Use synthetic payment instruments from Razorpay's Test Mode documentation only, no real card, bank, identity, actual customer info or transaction. The process does not start an actual provider order during initial startup; only owner checkout through the normal UI may initiate one.

Open the local studio URL printed after readiness. Use fictional email `razorpay-local-owner@example.test` and the chosen local test password. Normal owner sign-in, create a local invitation, save, preview, continue to Standard Checkout for the exact fixture quote. Confirm Test Mode visibly with owner-controlled provider account; stop if unclear. For failure/cancel, check no entitlement/publication. For capture, existing backend verifies the returned signature and independently observed exact captured payment; compare recognized local order, never treat browser success as settlement. No guest URL in this rehearsal. Never use any actual customer/payment. Stop process to discard local storage; clear private environment inputs and close test tab. No amount/key/account output is a prerequisite for this review.

## Holds and author status
Actual merchant account, newly rotated key validity, provider-hosted checkout/capture and manual owner session are **not tested by the author**. Production/private hosted route, payment, actual price, 12 calendar months, grants, scheduler, real guest publication, deployment and migration remain held. Client Linux has two older dirty checkouts; neither updated or overwritten. Independent native test of exact proposed mount is required before recommending owner invocation; actual provider/merchant decisions remain controller-owned.
