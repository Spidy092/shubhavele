# AT-F05: local keyboard/touch checkout phone correction, before and after

**Status:** Baseline phone-correction failure reproduced; exact candidate correction passes narrowly on local keyboard and emulated touch. Full AT-F05 remains open, and this note does not change the formal execution register.

- Baseline review commit: `151390cd5f6378437c3999dcac6ca7b65b111054`. All 501 relevant source blobs were verified before the isolated build; Astro generated 42 static pages. Served app HTML `3c9a102180e6aaca63db2e780eba954077eeb13d`, CSS `d07285d0847ace30119d782dbc56cdb7e3cd8a05`, JS `431bd71498d8c68e896731d08b41dc0df2dab385`.
- The registered scenario is to complete browse, edit, hide/reorder, preview, checkout return and guest viewing using keyboard, screen reader and touch. It expects usable focus order, labels, validation errors, dialogs and visible focus without a pointer-only dependency; hidden sections must be absent from accessible navigation, and each supported template must pass the agreed accessibility review.
- Measured scope: one Naadu journey, with catalogue selection, sign-in, claim and saved draft as fixture setup using ordinary browser interaction. This probe starts keyboard/touch coverage at the checkout controls and includes provider return, payment/publishing status and signed-out guest viewing. It is not a pointer-free browse/edit sign-off or an audit of every template.
- Local environment: served Astro build; real locally verified synthetic Better Auth owner, application and separate delivery Workerd with D1/R2; loopback-only sandbox-shaped [payment fixture](../../../tests/fixtures/checkout-provider.workerd.mjs) and a local SDK interceptor. No hosted requests, real Cashfree transactions, or customer records. Devices: Chromium 141 at 390×844 with a keyboard and at 320×800 with mobile touchscreen emulation and actual tap events. No physical phone, platform screen-reader, Safari or contrast checks.

## Reproduced defect: correction feedback is offscreen and misleading

1. In the local signed-in editor, go to **Preview and publish → Permanent link** and leave **Customer phone** empty. **Continue to checkout** triggers native required validation, returns focus to the phone input and does not issue any order request.
2. Enter `123`; submit with Enter on the focused button at 390px or tap the button at 320px.
3. The real `POST /api/invitations/:id/orders` returns HTTP 400 JSON `{"error":"CUSTOMER_PHONE_INVALID"}`. The rejected submission created zero database orders and made zero provider create, confirm, status or capture calls.
4. The application instead shows a global `role=alert`: “Checkout hasn’t been confirmed. Check the existing payment before trying again.” It is far above the visible form. The field still contains `123`, is not focused, remains browser-valid and has no `aria-invalid`, `aria-describedby` or `aria-errormessage`. Both screenshots visually showed the entered value and checkout button with no nearby correction guidance.

| Input | Visible phone bounds (y, CSS px) | Global alert bottom (y, CSS px) | Recovery |
| --- | ---: | ---: | --- |
| Keyboard, 390×844 | 637.47–681.47 | −3182.19 | 61 Tab presses from the post-error position to refocus the input |
| Emulated touch, 320×800 | 593.31–637.31 | −3390.59 | Field remained visible but unfocused and no nearby error appeared |

**Expected correction:** On confirmed, ordinary invalid-phone response with no order, expose a clear correction next to the labeled phone field, associate the error with the input, and allow correction immediately by keyboard and touch while preserving the typed value. Clear stale feedback on correction. This is not an order-creation bug: confirmed empty order state and an uncertain checkout are different situations. Preserve the existing reconciliation guidance when order state cannot be confirmed. The existing [server normalizer](../../../workers/application/payments.mjs) permits spaces, parentheses and hyphens, and the optional literal `+91` prefix, before enforcing ten digits. Do not impose a narrower browser format or alter server, payment or launch policy for this UX fix.

## Baseline scoped behavior

- The labeled `type=tel` / `autocomplete=tel` field and main action measured 44 CSS px high in both runs. At 390px, one Tab moved from the private-preview link to the field and one more to the checkout button; each showed a solid 2px visible focus outline. Publishing-status check used the same visible outline. Its normal Tab route after the provider return took 51 stops in this fixture; one Tab after it reached the resolved guest link. Focus styling was checked; contrast and screen-reader output were not.
- After correcting to a synthetic valid ten-digit phone number, each run exercised one order and one entitlement. Payment confirmation and publication reported separate `role=status` messages. The permanent link was hidden and the actual signed-out guest route returned 404 before publication promotion. The real local publication scheduler then finished; the owner status check exposed that exact link, which opened successfully and returned 200 in the signed-out context.
- The signed-out context held zero cookies and showed the expected ceremony but no hidden private ceremony text, with no horizontal overflow. No observed page errors. This is frozen-content evidence for one fixture, not template-wide accessible-navigation or paid-guest parity acceptance.

## Baseline commands and evidence identity

Build: `TMPDIR="$PWD/../tmp" ./node_modules/.bin/astro build` → 42 pages; build log SHA-256 `6f4d7aa7c0ce3b259633000d6ab91fba0f5f9d98ed12268538ccda4be7c306da`.

The opt-in local probe extended the committed [catalogue-owner browser fixture](../../../tests/catalogue-owner-browser.test.mjs); probe Git blob `e827447b6266e0bdbd45a57e375057db95ba0537`. The diagnostic intentionally asserts observed bad feedback and then continues with a corrected submission, so a green probe is not a green AT-F05.

```sh
for input in keyboard touch; do
  TMPDIR="$PWD/../tmp" CHECKOUT_QA_INPUT="$input" \
    PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium \
    node --test --test-concurrency=1 --test-timeout=175000 \
    --test-name-pattern='AT-F05 scoped native phone' \
    tests/at-f05-checkout-access-native.probe.mjs
done
```

- Keyboard: 1/1 diagnostic cases, zero skips, 13.94s test; log SHA-256 `8b8c6252db036ad657f914ffa82b7454adbff9bda959d27a7020f938732bd55f`; after-error screenshot SHA-256 `365225d0ef688fe1277d0600346aff89518605bd86a2013a042a31e8f586fd58`.
- Touch: 1/1 diagnostic cases, zero skips, 17.98s test; log SHA-256 `77edbe43ec56adeac9d623cbb44e2021d97e31f92bb89d37bb57f24eef50286c`; after-error screenshot SHA-256 `9609ba213cf6e6dda0ad27b433f9d3f738e9085903183f91663642e349e6d62f`.

## Independent candidate retest: the correction is now accessible within the tested scope

- Exact GitHub preimage [`6c3f6fb82a47693fbe3dd33a00ae1c0daf3938df`](https://github.com/Spidy092/shubhavele/commit/6c3f6fb82a47693fbe3dd33a00ae1c0daf3938df) plus only the phone-feedback runtime overlay: JS `61ca93218c3c8cb8ccd76af0a0024156eeafd090`, Astro shell `db1ebb8cfdaba4a073e09900e523cccf08ee8584`. The isolated source closure matched 499 exact preimage blobs plus these two changed blobs. Served compiled HTML SHA-256 `3872076431a8e0c406b7a663d2343e0e15fa34b1e8b687ce87a6a057adc868b1`; studio CSS remained `d07285d0847ace30119d782dbc56cdb7e3cd8a05`. The synthetic provider fixture was checked against its exact GitHub blob `9e298b56e5f33405dbfcfbb56216fede846515e0`.
- In each mode, the ordinary `123` application POST returned the same HTTP 400 and initiated exactly one GET for the same invitation. The authoritative response was HTTP 200 with `{"order":null}`. Prior to correcting the input, no database order existed and no provider activity occurred.
- The input retained `123`, received focus, exposed `aria-invalid=true` and the accessible description “Enter a 10-digit phone number. You can include +91.” That text is fully visible, 12 CSS px below the field. It has 6.60:1 computed foreground/background contrast (RGB 104/83/78 on 255/243/243); this is scoped error-text contrast, not a page-wide contrast audit or a screen-reader speech test. Field remained 44 CSS px high, with a visible 2px outline, and no page widened past the viewport.
- An additional 390px branch delayed delivery of the real empty-order response and deliberately moved focus to **Open private preview** during the wait, without altering the original phone. The inline error did not appear before readback. After readback it became visible and field-associated without stealing the user’s new focus. One Tab reached the marked phone input. This specific held-readback branch was not run in touch mode.
- Changing the input to `+91 (90000) 00000` cleared the text, invalid state and stale accessible description; the static relationship with the empty hidden node need not be removed. Both modes then completed existing synthetic checkout, confirmed one order and one entitlement, and opened the real signed-out guest website after the separate local delivery path was promoted. Hidden private ceremony text remained absent, guest cookies remained zero, and there were no observed page errors.

| Input | Phone bounds (y, CSS px) | Inline message bounds (y, CSS px) | Exact result |
| --- | ---: | ---: | --- |
| Keyboard, 390×844 | 636.88–680.88 | 692.88–714.56 | 1/1, zero skips; 18.11s case |
| Emulated touch, 320×800 | 592.92–636.92 | 648.92–692.30 | 1/1, zero skips; 16.56s case |

**Separate remaining usability issue:** In the 390px end-to-end keyboard path, payment return still put **Check publishing status** 51 normal Tab presses away. Once focused in the foreground owner page, the control had a visible solid 2px outline and the permanent invitation link was one Tab away after the status check. The correction above does not address discovery of publishing status on return. Full browse/edit/hide/reorder verification using keyboard and touch, and an actual screen reader across supported templates, were not completed here.

The opted-in retest extended the same committed browser test and local fixtures, with an isolated workspace temp/profile and the existing Chromium binary’s standard shared-memory path instead of the default test launch flag that disables shared memory. Earlier renderer exits during catalogue/sign-in setup were inconclusive, and an early diagnostic incorrectly required removal of the static description ID; neither is counted as an application assertion. The retest checks computed accessibility description and measured focus.

```sh
for input in keyboard touch; do
  t="$PWD/../tmp/exact-$input"
  mkdir -m 700 -p "$t/cache" "$t/runtime"
  delayed=0
  [ "$input" != keyboard ] || delayed=1
  TMP="$t" TEMP="$t" TMPDIR="$t" XDG_CACHE_HOME="$t/cache" XDG_RUNTIME_DIR="$t/runtime" \
    CHECKOUT_QA_USE_DEV_SHM=1 CHECKOUT_QA_DELAYED_FOCUS="$delayed" \
    CHECKOUT_QA_INPUT="$input" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium \
    node --test --test-concurrency=1 --test-timeout=175000 \
    --test-name-pattern='AT-F05 remedied native phone' \
    tests/at-f05-native-phone-correction-retest-final.probe.mjs
done
```

- Opt-in retest probe Git blob: `0ea367e9c1d4510a5c536d57f9d517b85407a5ed`.
- Keyboard log SHA-256 `db3f4cd67f1a1fcaeb2dcf28c95ade8eb9dabf0fdcb7165c88ce7ee70009c4a3`; correction screenshot `b5b01bdc3fe57eeca020393d5382e692006acae807bbfd105abe596d3a2eeaf5`; publishing-focus screenshot `094a8a93bf6bbfe0f4ae961e4bdd41e28a67e697942521f0ba9eb6e169808a3c`.
- Touch log SHA-256 `538e81c386ee26fe3c650dae27b1162821f6fa2ebda1b0a301af96815e6b7617`; correction screenshot `d1f726e44404aec16d830ce8182c6859591c8b949b8b5b3d2405d7f54df7061a`.

This supports a local phone-validation correction only. It does not close AT-F05 or approve accessibility, cross-browser behavior, live payment, or launch.
