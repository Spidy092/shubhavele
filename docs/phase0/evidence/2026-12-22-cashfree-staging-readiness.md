# Cashfree TEST checkout: staging preflight

Review base: `0fe6915454a749522910fa79cd1fab5d5ee53555`. This is local evidence for [REQ-041](../tickets/REQ-041.md) and [REQ-042](../tickets/REQ-042.md), not a hosted checkout result or commercial approval.

## Wiring reviewed

| Stage | Repository behavior |
| --- | --- |
| Offer | `GET /api/templates` returns `checkoutEnabled` and `sandboxPrice`. It now applies the same static checks as order creation. It does not ping the provider, read customer data or return credentials. |
| Create | A signed-in owner posts to `/api/invitations/:invitationId/orders`. A configuration error stops creation before the draft is frozen. A valid new order uses a frozen revision, integer paise and an idempotency key, and the server calls `https://sandbox.cashfree.com/pg/orders`. |
| Open and return | The browser loads the Cashfree v3 SDK in `sandbox` mode and uses the server-returned session. The provider return URL is `{APP_ORIGIN}/app/?order_id={order_id}`. Returning alone does not mark payment confirmed. |
| Verify and publish | `POST /api/webhooks/cashfree` is the app Worker’s exact webhook route. The order status/reconciliation route is `/api/orders/:orderId`. The server checks the provider’s paid order and matching captured payment; the delivery Worker serves the published object only after publication succeeds. |

## Before an approved restricted staging test

1. Confirm the staging app and its owner-only sign-in, test D1/R2 bindings and guest delivery host. Check that `/app/`, `/api/*`, owner `/preview/*` and guest `/i/*` land on the intended services. The checked-in Wrangler settings are local placeholders, not a staging or production configuration.
2. Use the merchant's **TEST** credentials as Worker secrets, `CASHFREE_MODE=sandbox`, and an authorized synthetic `PAYMENT_PRICE_PAISA` (decimal digits for integer paise, 100–100000000 accepted by code). Use the canonical HTTPS browser origin as `APP_ORIGIN`: no trailing slash, path, query, fragment or credentials. Do not copy secrets into Git, evidence or chat.
3. If configuring an order notify URL, use the staging application Worker’s full HTTPS `/api/webhooks/cashfree` endpoint. That URL is optional for order creation; a matching paid order may also be found through scheduled or owner reconciliation. Confirm the provider’s TEST settings and the URL routing separately.
4. Read the staging `/api/templates` response before attempting checkout. The amount and INR should match the authorized test quote. A true flag only means settings passed local checks; it does not prove merchant permission, credentials accepted, webhook registration, SDK availability, capture, or publication.
5. In an approved test, cancel once and check that the same order is recoverable. Complete one test payment; confirm the recorded amount/currency and provider-verified result, then open the guest URL signed out. Retry a temporarily unavailable publication without a second checkout. Record TEST order/revision IDs and outcomes without recording secrets or personal data.

## Local verification

The first regression failed on the old API: price `1e3` was advertised for checkout, although the create path refused it. Local validation now covers missing and out-of-range prices, decimal and exponent notation, invalid and noncanonical return origins, HTTP notify URL, missing or whitespace key, wrong gateway mode and production. The fixture asserts rejected configuration creates neither a frozen revision nor a payment order and makes no provider request. It also checks a valid static quote and exact configured return/notify paths with synthetic inputs. Read-only order recovery remains available independently of the catalogue flag.

- `node --test tests/application.test.mjs tests/payment-sandbox.test.mjs tests/customer-journey.workerd.mjs tests/publication.test.mjs tests/publication.workerd.test.mjs`: 35 passed, none skipped. Includes local workerd/D1/R2 with a synthetic gateway. The expected injected publication error was recovered in the customer journey fixture.
- `node --check` on both changed worker modules and `git diff --check`: passed.

No actual Cashfree account, credentials, merchant allowlist, externally routed webhook, customer record, live charge, production build, or deployment was tested. This does not close Phase 4.
