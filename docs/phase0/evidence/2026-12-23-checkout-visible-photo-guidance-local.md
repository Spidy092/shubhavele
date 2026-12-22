# New checkout: definite photo error versus uncertain payment

This extends the local [new-order media preflight](2026-12-23-checkout-visible-photo-preflight.md). The UI replaces the generic check-first guidance only for a new checkout that returns `409 CHECKOUT_MEDIA_UNAVAILABLE` and then explicitly reads back `order:null` for the same invitation. It tells the owner to replace or remove the photo, save, and try checkout again. The ordinary error remains if an order existed, the readback fails or is malformed, or a different error occurs. No automatic provider retry, status change, new payment policy or rollout.

Independent integration: 42 Astro pages built, served JS matched the source, and all 13 Chromium tests passed (28.2 s): eight new guarded branches and five pre-existing pending/payment recovery cases. The browser branches simulate the checkout contract; the separate native Workerd/D1/R2 test verifies the real Worker response and absence of seeded platform or live payment side effects. Shell artifacts and fixture proof are local only. No hosted sign-in, staging Cashfree, service deployment or formal REQ-066 closure.

Run on a local Chromium-enabled checkout after building static files:

```sh
node_modules/.bin/playwright test --workers=1 --grep 'checkout media guidance:|lost checkout response|changed sandbox quote|missing frozen amount|existing order can still be verified' tests/studio-dashboard.spec.ts
```
