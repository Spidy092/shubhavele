# REQ-080 · mounted fee fixture teardown · 28 December 2026

## Exact scope

Base: `c19d43832b896f813825b9a1d2f304c4370abcf7`.

Changed only `tests/customer-registration-fee-mounted-native.browser.mjs` and this evidence file. The test now closes the browser context and Chromium before disposing the disposable Miniflare runtime. Cleanup continues through runtime disposal when either browser cleanup step throws. Existing assertions and application files are unchanged.

The prior REQ-080 handoff recorded the combined native/pure slice at 3/4, with the mounted fee test failing during fixture shutdown with `UND_ERR_SOCKET`. An isolated diagnostic passed when Chromium closed before Miniflare disposal. This patch records that order directly in one cleanup hook and retains the no-egress assertion.

## Verification

- Node `v24.22.3`, repository locked dependencies and system Chromium `/usr/bin/chromium`.
- `XDG_CONFIG_HOME=/tmp/req080-astro-config ASTRO_TELEMETRY_DISABLED=1 npm run build` completed with 43 pages.
- `LOCAL_CHROMIUM=/usr/bin/chromium CUSTOMER_NATIVE_DIST=dist node --test --test-concurrency=1 tests/customer-registration-fee-mounted-native.browser.mjs` passed 1/1 in 12.10 seconds.
- The serial focused regression command with `LOCAL_CHROMIUM=/usr/bin/chromium CUSTOMER_NATIVE_DIST=dist node --test --test-concurrency=1` over `tests/customer-registration-fee-mounted-native.browser.mjs`, `tests/customer-named-registration-draft-native.browser.mjs` and `tests/customer-named-registration-timezone-native.browser.mjs` passed 3/3 in 25.72 seconds.

The test uses fictional local owner accounts and disabled registration drafts. It observed no external requests or post-setup writes. This verifies native fixture cleanup and the selected presentation scenarios. Admission, paid registration, merchant/provider operation, an authorized production setting and formal requirement acceptance remain outside this evidence.
