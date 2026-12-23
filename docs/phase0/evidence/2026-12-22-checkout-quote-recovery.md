# Phase 4: the amount shown before a resumed checkout

**Scope.** Local review evidence on `b485e5b8a0562ce5670ec676279085a2673fbc90`, for the amount-display part of [REQ-041](../tickets/REQ-041.md). No new offer, price or policy was approved. No changes to service credentials, Workers, D1 schemas or hosting.

The studio used the latest catalogue price for both a new checkout and an existing frozen order. A change after loading the page could also open the sandbox payment SDK without showing the amount on the newly created order. The studio now shows an existing order’s own amount, compares the returned quote before opening the payment provider, and asks the buyer to review and resume the same order after a change. Missing or invalid frozen amounts do not fall back to the current catalogue. The payment-status action remains available.

## Verification

- `node --test tests/payment-sandbox.test.mjs tests/customer-journey.workerd.mjs`: **15 passed**, none skipped. The integrated journey ran actual local workerd, D1, R2 and signup/sign-in with a synthetic Cashfree provider. After the initial 12,345-paise order, the current catalogue changed to 19,900 paise. The recovered order remained 12,345 paise and INR in the reload and paid response. The original frozen revision was published; only one order was created.
- `node --test tests/publication.test.mjs tests/publication.workerd.test.mjs`: **15 passed**, none skipped.
- `tests/studio-dashboard.spec.ts`: **10 Chromium cases passed** using a loopback copy of the repository’s studio HTML, styles and JavaScript with fixture API responses, including the two new price tests. The new test failed on the previous studio script. At 390 × 844, a ₹100.00 catalogue quote and a ₹62.50 created order did not open the simulated provider until an explicit resume. Reload retained ₹62.50. A missing order amount caused no order write or payment SDK call. The runner used a static extraction of the Astro page, not a production Astro build. The first local harness omitted the base stylesheet, causing four unrelated hidden-control assertions to fail; all ten passed after restoring the original stylesheet.
- `node --check public/app/studio.js` and `git diff --check` passed.

**Still open:** actual Cashfree sandbox account and hosted checkout, physical devices, a production build, and full commercial terms or tax/rights approval. No real money, customer record or deployment was used. This slice does not close Phase 4.
