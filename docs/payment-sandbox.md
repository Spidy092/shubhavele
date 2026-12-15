# Shubhavele Cashfree sandbox checkout

This integration is **sandbox-only**. It never contacts the production Cashfree gateway and includes no merchant credentials, payment instruments, production endpoint, GST assumption, or real payment. Credentials need a merchant-controlled, authorized sandbox setup.

## Configuration

| Binding | Value |
| --- | --- |
| `DB` | Application D1 DB with invitation, revision, payment and publication migrations (0002–0004). |
| `CASHFREE_MODE` | Explicitly `sandbox`. Anything else disables checkout/verification. |
| `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET` | Worker secrets for the Cashfree sandbox. Never set these in Astro/public variables, documentation, tests or a committed config. |
| `PAYMENT_PRICE_PAISA` | Confirmed test price in whole paise. No fallback price is assumed. Currency is INR. |
| `APP_ORIGIN` | Trusted HTTPS application origin; Cashfree return is `/app/?order_id={order_id}`. |
| `CASHFREE_WEBHOOK_URL` | Optional full HTTPS notify URL for the configured application webhook, `/api/webhooks/cashfree`. Register the endpoint with the sandbox merchant account for payment events. |
| Worker cron | Invoke `reconcilePendingPayments` and the independent publication-job runner. Reconciliation is also available to the authenticated order owner on demand. |

Do not enable a public hosted sandbox checkout unless the merchant sandbox and configured HTTPS domain are approved. Cashfree’s [hosted checkout guide](https://www.cashfree.com/docs/payments/online/web/redirect) documents SDK use, domain whitelisting and server-side checks. Use fictional test contact details on sandbox; the order endpoint passes the customer’s phone to Cashfree as required but does not store it or other personal fields in payment tables. Keep raw webhook bodies and provider errors out of access/application logs. Retain the minimal order/capture history according to the approved policy.

## Results and recovery

- The owner, invitation and immutable revision are verified in D1 before any Cashfree order is created. Price is configured server-side. Each invitation can have one creating, active or payment-confirmation-pending order; a checkout already started for a different revision must resolve or expire before creating another. Retrying order creation preserves its order ID and provider idempotency key. If the order already exists because Cashfree accepted it before a connection failure, retry reads it from Cashfree.
- A browser redirect never creates an entitlement. The webhook authenticates exact raw bytes using HMAC-SHA256 over the timestamp header plus the raw body, with Base64 signatures. A valid success event also needs Cashfree to confirm both the matching order and captured payment (order ID, amount, INR, PAID/SUCCESS and captured status). Replays are idempotent. Valid non-success events do not grant access.
- Confirmed capture, paid state, single entitlement and initial publication job are atomic D1 writes. The published link is not returned from payment endpoints; the publication worker separately verifies delivery. Late second captures remain in the payment register without replacing the first grant or publication. Review duplicate captures operationally; this integration does not issue refunds.
- If a gateway call or D1 write fails, a failed webhook response allows Cashfree retries. Scheduled polling recovers missed webhooks and unknown order-creation outcomes. It checks recently expired/superseded rows at a slower cadence for possible late captures; independently verified webhooks can still settle historical known orders. Monitor payment failures and publication lag before launch.
- `node --test tests/payment-sandbox.test.mjs` exercises SQLite with all real migrations and a fake Cashfree transport. It does not require secrets or contact Cashfree. An authorized end-to-end Cashfree sandbox checkout, provider webhook arrival, and Worker cron/D1/R2 deployment have **not** been claimed or run from this workstream.

## Vendor references

Verified on 2026-12-15: [Create Order and API idempotency](https://www.cashfree.com/docs/api-reference/payments/latest/orders/create-order), [Get Order](https://www.cashfree.com/docs/api-reference/payments/latest/orders/get-order), [Get Payment by ID](https://www.cashfree.com/docs/api-reference/payments/latest/payments/get-payment-by-id), [Get Payments for an Order](https://www.cashfree.com/docs/api-reference/payments/latest/payments/get-payments-for-an-order), [Payment Webhooks](https://www.cashfree.com/docs/api-reference/payments/latest/payments/webhooks), and [Webhook Signature Verification](https://www.cashfree.com/docs/payments/online/webhooks/signature-verification).
