# AT-A09 · Missing required asset on retry preserves the last live invitation

**Review source:** [`cfce6e09831c4fbe3a2f76d0fedaf1932069e81c`](https://github.com/Spidy092/shubhavele/commit/cfce6e09831c4fbe3a2f76d0fedaf1932069e81c). **Independent local recommendation:** **Passed for the registered required-asset removal variant.** This note does not edit the execution register or promote any requirement to accepted.

## Registered scenario and coverage

[AT-A09](../registers/scenarios.csv) action: “Remove or incompatibly change the pinned renderer/required asset before a publish retry.”

Expected: “Publication fails clearly and preserves the last valid site; no legacy fallback or unrelated design is silently substituted.”

The row specifies one remove-or-change action with the renderer/required-asset shorthand; it does not require two separate executions. This case selects the **remove required asset** alternative, with a genuinely last-valid guest site already live. It does not exercise missing or incompatible renderer binaries/pins, proprietary or licensed asset rights, or the broader customer/Studio gates in [REQ-090](../tickets/REQ-090.md). At the checked source pin, the 129-row execution register had two locally Passed outcomes (AT-A06 and AT-B02) and 127 Not run, including AT-A09. No state was changed in this evidence patch.

## Native runtime and fixture

Independent local QA finished 23 December 2026 at 00:34 IST. One fictional customer owner authenticated normally using native Better Auth and captured local verification; a separate unsigned Chromium context acted as guest. Chromium 141.0.7390.0 at 390×844 CSS pixels, Node 24.24.0, Miniflare 5.20261210.0. Actual application and independent delivery Workers, four exact migrations in disposable D1 and native R2. The single buyer order was an existing loopback-only Cashfree-shaped fixture with intercepted SDK; no external vendor, real charge, mail or hosted deployment. Only a generated 1×1 PNG was used.

All **501 relevant product/fixture Git inputs** matched the pinned source: complete `src/` and `public/`, application/shared/delivery closure, four migrations, config/lock, and the existing [catalogue browser harness](../../../tests/catalogue-owner-browser.test.mjs) and [loopback checkout fixture](../../../tests/fixtures/checkout-provider.workerd.mjs). The 42-route Astro output was reused from a source-identical build. Served HTML, JS and CSS blobs: `3e74af76b779e299958d016b5601364aa5a9009e`, `765128ea1c34c30b670b5f710183e100f164c30e`, `d07285d0847ace30119d782dbc56cdb7e3cd8a05`. Two disposable fault operations and the appended case exist in the separate probe, not application code.

## Results

| Step | Exact observation |
| --- | --- |
| Generate and publish valid A | Real browser verified the single synthetic order, native scheduler promoted generation 1, and the unsigned delivery context received 200 with the genuine Naadu title/HTML. Record its bytes, ETag, URL, frozen revision and paid entitlement. |
| Prepare and first attempt B | Use the actual editor to attach a new valid generated PNG and save a distinct title. Confirm exact private R2 bytes and owned D1 media row, then queue native B as generation 2. Force one transient publication-storage read outage in the local Worker test fixture. Generation 2 becomes retry with `publication-infrastructure-error` while the required input is still intact and has not been promoted as a public asset. |
| Remove the required input before retry | Remove only the new PNG's disposable R2 object; leave draft, reference, order and existing live snapshot untouched. Advance only generation 2's test backoff, then use the owner's real **Retry publishing (no extra payment)** button. It retries exactly generation 2; the server returns `publication-media-unavailable` and retains generation 1. |
| Verify clear failure and no fallback | The actual owner screen says the update could not be published, the current link still shows its last published version, and no extra payment is needed. Unsigned delivery on that very URL returns identical A HTML bytes and ETag and 304 with that ETag; the live revision, generation, stored expiry and URL stay unchanged. There is no guest-visible B, alternative theme, partial candidate or public B image. |
| Prove same-generation recovery control | Restore the exact synthetic PNG bytes and metadata in local R2. Retry that same B without changing its pinned snapshot, order or request key. Generation 2 replaces A at the same URL, actual delivery returns the exact new Naadu output and new ETag, and the public asset bucket has the exact PNG bytes. Loopback create, confirmation, status and capture counters remain at one apiece, and one entitlement remains. |

**UX boundary:** The already-live failure panel accurately distinguishes the failed update from the stable invitation and explains no extra charge. It does not name the missing image there, while the authorized backend status does. This run did not demonstrate an owner-only replacement flow for a permanently unrecoverable original; the positive control is a controlled restoration of test bytes, not a hosting or support procedure.

```sh
TMPDIR="$PWD/../tmp" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/installed/chromium \
  node --test --test-concurrency=1 --test-timeout=185000 \
  --test-name-pattern='AT-A09 native required asset' tests/at-a09-native-asset-retry.probe.mjs
```

**1 case passed, 0 skipped** (21.70 s case, 23.66 s total), zero owner-browser page errors. Optional native probe Git blob `f03642060de0db777bc4834ad7cdd5c3e300a6fe`; raw log SHA-256 `b9e9e34eb5b140ed45954eb027dee6b45b644738926e297eefb62715acf4fd76`. Test-only retry scheduling, not a backoff-duration check or a service restoral exercise. No hosted traffic, other renderer, Studio service/delegation, real policy, physical device or launch approval.
