# Razorpay TEST · Standard Checkout server signature prerequisite (26 December 2026 IST)

Owner-authorized isolated L scope [#111 8091371968](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8091371968), inspected main `6f8d1b8eb08aaf8ad6eb28601f76804e07bfa9f0`; all 70 then-open PR file lists checked with no proposed signature-path overlap. J #294 is separate provider observation; G owns proposed durable provider pin/receipt persistence. No existing file changed.

[Razorpay Standard Checkout official integration steps, verified 26 December 2026](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps) require server-side signature verification over the server-stored provider order ID, a pipe separator, and returned payment ID, HMAC SHA-256 using the server-held secret. Provider signature authentication and independently observed payment status are distinct. No real provider credentials, requests, checkout, webhook, captures, payment, fulfillment or production changes were used or authorized by this test.

## Exact narrow interface

`verifyRazorpayTestCheckoutSignature(pin, keyConfig, callback, receiptState)` is an unmounted Worker-compatible ES module, not a route or authorized caller. Independently trusted inputs:
- Exact existing #294 TEST immutable pin shape `{provider, mode, merchantRef, receipt, amountPaisa, currency, providerOrderId}`; provider razorpay, mode test, INR, existing direct sandbox amount bounds, known non-null provider order ID.
- Server-selected exact `{provider, mode, merchantRef, keySecret}`, matching immutable provider/mode/merchant. Never select secret or pin from client callback.
- Trusted observed `{kind:'unclaimed', providerOrderId, providerPaymentId}` for exact callback tuple. Missing/uncertain/claimed or mismatched observations emit no new candidate. This is not a reservation or a proof of current ledger authority.
- Untrusted exact three-field Checkout callback `{razorpay_order_id, razorpay_payment_id, razorpay_signature}`. Callback order ID must exactly match persisted provider ID; opaque order/payment ID syntax matches #294, signature exactly 64 hex digits. Native `crypto.subtle.verify` verifies HMAC bytes for the persisted order ID and payment ID; no handwritten MAC string comparison, no logging or return of signature/secret. The identities captured before the asynchronous verification are the identities emitted.

Return only `{kind:'authenticated_callback', providerOrderId, providerPaymentId}` or generic `{kind:'unavailable'}`. Valid signature alone proves neither capture nor entitlement nor uniqueness. Two concurrent reads that see the same unclaimed state can emit identical candidates; a durable canonical transactional caller must atomically recheck/consume the exact scoped callback/capture and provide existing receipt on authorized replay where appropriate. That writer, merchant-secret loading/current configured pin, independent complete fetched order and payment observation (#294), schema/policy, actual authenticated route and customer checkout integration remain separate pending work. No client boolean may stand in for trusted receipt state; an actual provider order missing from storage must be recovered independently before this verification.

## Actual isolated test receipt

Node 24.24.0, native Node WebCrypto with independent Node `createHmac` fictional vectors; no external packages required, no network/provider, database, application/Worker route or real data. Initial 7/7, then exact async observed-identity snapshot refinement and eighth group. Final command `node --test tests/razorpay-checkout-signature.test.mjs`: **8/8 PASS**, 0 fail/skip/cancel, 589.913486ms. Positive exact and uppercase hex, substitute order with valid substitute MAC, wrong payment/secret/provider/merchant, malformed IDs/hex/missing state, claimed exact replay and unknown/wrong scope denied, simultaneous observations deliberately both return candidates (proving atomicity is not supplied), and mutation of inputs after async start does not alter authenticated returned IDs.

- Module `8e7002a6257e10d6dfb219adfd7c358b9e309fe7`
- Native test `f6608a338885ebfdd1eea30c6261e5de8369995d`

Author test only. Workerd execution, persistent atomic replay/capture, real provider observation, full app build, mounted flow, payment/hosting entitlement, integrated release and live readiness are not verified. Two nonauthor peers and designated independent actual integration verification remain separate; no main/tracker change.
