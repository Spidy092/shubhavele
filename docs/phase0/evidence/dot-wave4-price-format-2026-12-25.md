# Wave 4 J — fictional INR display only (2026-12-25)

Exact tested base `eb31d6998eeb2652622494329ec813f5034c5e8b`; reservation issue #111 comment 8063513135. Owner D04 and PRICE-01 distinguish private draft presentation from commercial approval, with integer INR minor units. Final prices remain pending. The static test fixture explicitly uses fictional amounts.

## Defect and correction

The existing mock money formatter divides by 100 and lets JavaScript coerce its argument. A missing/null amount looked like ₹0.00, fractional paise rounded to a seemingly exact amount, and adjacent largest safe integer minor-unit values rendered identically. The new formatter presents unsupported/absent values as “Price unavailable,” preserves numeric zero distinct from absence (display only), and uses integer division/remainder plus the existing INR/en-IN format parts for exact paise. This neither expands nor enforces valid product-price ranges. The existing positive-price parser, controls, UI actions, labels for no active price, commercial rules and history are unchanged.

## Reproduction and limits

`node --test tests/price-admin-money-format.test.mjs`, Node 24.24.0, exact source fixture copied as text. The test extracts only the pure money declaration; it does not initialize the module, DOM, HTTP, a Worker or database. No installed dependencies or outbound network needed.

Baseline formatter blob `f1479a4da06f471ee7939c8399b9389d25e673c7`: 2 passed / 3 failed (795 ms), all three expected causal failures. Corrected formatter blob `098162f84e7eb77bcf96ebef7007833bbdb00c87`, new test blob `1c9ad1a11cfd5e23205954b41d09562efd75712b`: 5 passed / 0 failed / 0 skipped (1.56s). Cases cover Indian grouping, positive minor units, distinct numeric zero, malformed/missing values and exactly adjacent large synthetic values. Independent review remains separate.

This is mock presentation arithmetic only, not connected UI or long-text reflow evidence; no runtime mount, auth, payment, billing, checkout, real prices, actual product availability, ledger, controls interaction, or formal acceptance is tested. No production changes. Revert this three-file candidate to remove the change.
