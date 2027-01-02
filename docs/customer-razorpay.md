# Customer checkout with Razorpay Test Mode

Run `npm ci` with Node 24. Copy .env.example to .env only for a new setup. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET from the same Test account. Use a separate LOCAL_TEST_OWNER_PASSWORD of at least 12 characters. Set PAYMENT_PRICE_PAISA to 100 for ₹1 and RAZORPAY_TEST_HOSTING_DAYS to 1 for the local test. Keep .env private.

Run `npm run build` and then `npm run razorpay:dev`. The launcher checks the merchant account with the Node SDK and serves [the local studio](http://127.0.0.1:8789/app/). Sign in as razorpay-local-owner@example.test with the local password. Create an invitation, complete the required fields, wait for save and review the version and plan. Choose Continue to checkout. Confirm Test Mode and the displayed amount before using Razorpay's test netbanking and choosing Success.

Check payment status if confirmation is delayed. Check publishing status and open the permanent invitation in a signed-out browser. Restarting the launcher discards local records and links. Razorpay retains its Test records.

The Worker creates the provider order via POST /api/invitations/:id/orders, using server pricing. Only the public key ID goes to Checkout. POST /api/orders/:orderId/verify-razorpay checks the signature against the stored order ID. Capture must be confirmed before publication. A dismissed modal or browser success message alone cannot grant access.

This launcher rejects live credentials. Production requires a separately configured live provider, deployed storage and publication services, commercial pricing and verified recovery. See [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/).
