# Editable administrator pricing — isolated preflight

Observed source: main `37e68e18`, latest review `012123beb008b92da27c027fc227031a9505a4fa` (payment source and migration blobs match). The real sandbox Worker currently reads `PAYMENT_PRICE_PAISA` from configuration, creates a captured amount/currency in `payment_orders`, and explicitly refuses production checkout. There is no shipping price-admin route. Studio allowance preflight is separate and must not infer entitlements from prices. This patch introduces neither a real payment plan nor a commercial approval.

Owner decision: authorized administrators should be able to change product prices. Actual prices, terms, refund policy, real admin grants and pricing authority remain owner-configured; test numbers are fictional sentinels. No default price, currency inference, discount, tax or plan term is created. The injected synthetic policy explicitly supplies INR, amount bounds, expiry, and whether a reviewer must be distinct. With no policy or current MFA/role/action/scope grants, administration fails closed.

## Rehearsal
- Create/edit a draft amount in integral paise; exact revision and review digest pin amount, currency, version and policy. Editing invalidates approval. A distinct reviewer is required only when the supplied policy explicitly says so. Activation checks the current reviewer grant, exact review, policy fingerprint and previously observed active generation. No default administrator access.
- Retirement removes the active version, without rewriting a historical record. A rollback creates a new draft from a historical snapshot, requiring a new review and activation; it does not revive older quote IDs or grants.
- A buyer's synthetic quote is bound to its product/version, generation, amount/currency, policy, invitation and buyer, and expires at the explicit policy boundary. A stale quote yields `quote_refresh_required` and no order. No replacement after a recorded original order; that order retains its immutable price. Historical order read has independent explicit original-buyer access even if current new-sale policy is disabled.
- Transactions, exact idempotent operation binding, append-only audit and two independent competing SQLite writers exercise failures, revocation, stale revisions and replay. A file with unrelated SQL objects is rejected. No production schema or API changed.

```sh
node --test tests/price-admin-preflight.test.mjs tests/payment-sandbox.test.mjs
```

Executed: **27/27** (6 new price-administration cases, 1 added actual application-order amount regression, 20 prior sandbox-payment cases). Existing payment Worker preserves an existing order amount when the configured quote changes and uses the new configured amount only for another invitation. The provider in this test is the existing mocked sandbox. **The price preflight is not yet wired into the deployed Worker/customer checkout.** The existing application must enforce the current server-issued quote generation before creating a new real order; no real orders, amounts, merchant credentials, account grants or financial effects are created here. Integration requires approved authoritative admin roles, policy, product catalogue and durable DB/checkout migration plus independent review.

Follow-up integrity guard: a historical amount is checked against its exact prior review digest before copying; activation rechecks reviewer authority after the final actor authorization callback. Synthetic tampering and late reviewer withdrawal both roll back. Rerun 28/28 and native five-width UI 1/1.
