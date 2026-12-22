# AT-F05: find publishing status after a verified payment return

**Scope:** Independent before/after test of the paid-return keyboard path in one local Naadu fixture. The prior [checkout phone issue](./2026-12-23-at-f05-native-checkout-phone-feedback.md) is separate. This check does not close AT-F05, change formal execution records, or prove the whole customer accessibility or hosting flow.

- Baseline: review commit [`43615d06c9f2407ab84f024208b8f83324dfda91`](https://github.com/Spidy092/shubhavele/commit/43615d06c9f2407ab84f024208b8f83324dfda91), all 501 required source blobs exact. Actual compiled shell `bf4134e8ef0a078d0d4cbde80e0f79724d36ceee`, JS `61ca93218c3c8cb8ccd76af0a0024156eeafd090`.
- Candidate: same verified preimage, 499 unchanged blobs and two exact source changes: JS `2c3ce20c18de9c327b232955ef56ffa43fe3b5eb` and Astro shell `cc5a476d4d7c043d89f15ee4ebce123a1345f299`. Served compiled shell `381dec5ba0b25187775a02087f9e5d5855f76275` (SHA-256 `366fb80da3c9f36cd9d97b71282ec5fc54dd4e567ba4cebeed76d12d0cfb4619`); same studio CSS `d07285d0847ace30119d782dbc56cdb7e3cd8a05`.
- Local 390×844 Chromium 141, Node 24.24.0, Playwright 1.65.1 and Miniflare 5.20261210.0, with real disposable Workerd/D1/R2, a verified synthetic Better Auth owner, the [existing catalogue/browser fixture](../../../tests/catalogue-owner-browser.test.mjs) and [exact loopback payment fixture](../../../tests/fixtures/checkout-provider.workerd.mjs). Ordinary catalogue and sign-in are fixture setup. Checkout return and the status path use real keyboard navigation and separate application/delivery workers. No hosted account, actual payment or customer data.

| Case | Exact observation | Diagnostic result |
| --- | --- | --- |
| Baseline, normal verified return | No publishing shortcut on the ordinary workspace or verified return. Focus landed on the editor title; 51 normal Tab presses to **Check publishing status**. At destination, solid 2px visible focus, page scrollY 3493 CSS px. | 1/1, no skips, 20.95s |
| Candidate, normal verified return | No shortcut on the ordinary workspace. Existing same-order server verification resolves first. Focus lands on the **Payment confirmed** summary; one Tab reaches **Go to publishing status**, Enter moves focus to the existing visible **Check publishing status** control. Both showed solid 2px focus. The shortcut itself made zero same-origin API calls and did not change the URL. | 1/1, no skips, 19.94s |
| Candidate, owner's keyboard focus moved during verification | Actual HTTP 200 same-order verification response held after Workerd produced it. No shortcut before return processing received that response. Real Shift+Tab and Tab generated observed focus events out of and back to **Account**; after release the same Account element stayed focused and no new focus event fired. Two normal Tabs reached the shortcut from that position. Enter again moved focus to existing status with no URL change or API request. | 1/1, no skips, 9.58s |

All three verified the same order and saved revision after the native return. Payment and publication remained separate status messages; the permanent link stayed hidden and the signed-out guest route returned 404 while publication was pending, then 200 after the real local scheduler and owner status check. Each created one order and one entitlement. The local provider reported one create, one synthetic confirmation, one order status read and one capture read; the shortcut added none. No page errors were observed in these exact runs.

## Reproduction and evidence identity

The opt-in local test extends the linked catalogue harness and removes Playwright's default `--disable-dev-shm-usage` when `CHECKOUT_QA_USE_DEV_SHM=1` so Chromium can use the runner's available shared memory. The ordinary-workspace absence assertion is exercised in both baseline and candidate. A preliminary renderer crash and an invalid held-focus setup (zero real Tabs) are not counted below.

```sh
d="$PWD/../tmp/checkout-return"
mkdir -m 700 -p "$d/cache" "$d/runtime"
# Set case: baseline=observe/0; candidate normal=shortcut/0; candidate moved=shortcut/1.
TMP="$d" TEMP="$d" TMPDIR="$d" XDG_CACHE_HOME="$d/cache" XDG_RUNTIME_DIR="$d/runtime" \
  CHECKOUT_QA_USE_DEV_SHM=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium \
  CHECKOUT_RETURN_EXPECT="$expectation" CHECKOUT_RETURN_MOVE_FOCUS="$moved" \
  node --test --test-concurrency=1 --test-timeout=175000 \
  --test-name-pattern='AT-F05 native publishing status' \
  tests/at-f05-publishing-return-discovery.probe.mjs
```

| Case | Probe Git blob | Log SHA-256 |
| --- | --- | --- |
| Baseline | `18b14e3f6ab59134f08bcaa91c29f6106542c881` | `d25e4cf6842357e7fbbd37d23f4b50271db8b281d6d812cbcc5d3873cd8ede36` |
| Candidate normal | `dbb727b45403f5277eba29c9f3b24cfe2f351545` | `8c494d31f30c7fe394caeb100f987ae3c6881b5f782ee9c0394038f074537144` |
| Candidate moved focus | `9c672da7fcfd97cc4dbbf75a7f0751703de29e52` | `043f0e88b082dbda538df5cf742662765450e135fcd872a42d6b0d5d5417c1e8` |

Publishing-focus screenshots SHA-256: baseline `3ae4fc251ed793a6435a670a21a2eadb9b0364b749cbf7f5b1fc30583e1f4896`; candidate (identical at the destination in both native cases) `83840f0f518e8cb557d3728efbad2eace57c75b1a6331f8782bbe84f2184687a`.

This covers the verified same-order return and the real pending publication destination only. It does not independently exercise the shortcut on unpaid or stale return, alternate publication actions, touch, physical phones, screen readers, or every supported template.
