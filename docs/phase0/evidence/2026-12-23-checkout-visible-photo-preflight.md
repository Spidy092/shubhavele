# New checkout holds an unavailable visible photo before ordering

Baseline [`9ef50b52b2debdcbe1c664701c73b5cab741296b`](https://github.com/Spidy092/shubhavele/commit/9ef50b52b2debdcbe1c664701c73b5cab741296b), application `42e94c9c1b1731ce4b0027b0bde650c9abbccb21`. A verified owner with an otherwise valid saved invitation, whose visible cover was missing from disposable private R2, received a 200 checkout response; one revision, one order and one in-memory provider creation were recorded. No payment was made.

The new-order path now checks every visible photo in the selected draft's private storage before freezing or contacting checkout. It checks size and stored integrity metadata, not just the media row or binding shape. Missing or incomplete bytes return `409 CHECKOUT_MEDIA_UNAVAILABLE` with no revision or order. A storage read failure returns `503 temporary_failure`; it does not tell the owner the photo was definitely lost. Hidden sections remain omitted and do not require their R2 bytes. An explicitly corrected saved draft can create one unpaid mock session at its new version. The guard uses only bounded private reads, not copies or public writes. Existing payment status/reconciliation, explicit Resume, and paid publication/correction paths are unchanged; later storage loss still needs the existing recovery path.

```sh
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/checkout-visible-photo-preflight.workerd.test.mjs
TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=120000 tests/application.test.mjs tests/payment-sandbox.test.mjs
```

New native Workerd regression **1 passed, 0 skipped** (6.06 s): actual Better Auth sign-in, private D1/R2, in-fixture lost cover and incomplete restore, read outage vs confirmed missing, owner correction, private checkout parity and no public writes or network egress. Surrounding application/payment tests **24 passed, 0 skipped** (23.87 s). Fixture checkout was unpaid and had zero confirmations. This adds local REQ-066 preflight evidence only. It does not prove hosted storage, Cashfree, browser copy, or release readiness. Browser handling should preserve the existing order readback; show replace/remove-photo guidance only for this typed new-order refusal after confirming no outstanding order, otherwise keep the check-before-retry message.
