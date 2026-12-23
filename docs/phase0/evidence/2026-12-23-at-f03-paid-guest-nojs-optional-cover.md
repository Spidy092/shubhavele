# AT-F03: paid guest essentials without JavaScript under a delayed and failed cover

**Status:** One supported paid guest surface passed this narrow local fallback check. Full AT-F03 and AT-F04 stay open; this note does not modify the execution register or assert physical-device support.

## What this adds

Earlier [local coverage](./2026-12-22-qa-evidence-crosswalk.csv) tested progressive details and event links in compiled demos. This run used one actual frozen owner-edited guest publication and its normal Delivery Worker, not a demo route. It exercises failure *after* a successful publication of an optional image, not the [DEV-05-adjacent Classic Ivory gallery hide/show](./2026-12-23-at-a04-classic-ivory-native-slice.md) or earlier pre-publication required-asset failures.

- Exact source review pin [`383fbd2b6ed411e1144a3efa4b46b40444978be4`](https://github.com/Spidy092/shubhavele/commit/383fbd2b6ed411e1144a3efa4b46b40444978be4). Verified 503 exact app, static, delivery, shared source and fixture closure files. Served compiled app HTML Git blob `381dec5ba0b25187775a02087f9e5d5855f76275`; JS `2c3ce20c18de9c327b232955ef56ffa43fe3b5eb`. Shared HTML renderer `7b24457736d16d0c061dca7f83e11649f1c5fe3b`; Delivery Worker `a88a57f2c60ea1be53645a09cfa1788e64caf425`.
- Real local verified synthetic owner edited a Naadu draft, added date/venue/map and uploaded a 68-byte synthetic PNG with alt text. Native Workerd/D1/R2 persisted it, the existing loopback payment fixture created one synthetic order and the scheduler promoted its frozen guest HTML. A normal signed-out browser saw the guest publication and the valid 1×1 cover. A fixture-only local HTTPS asset transport served the actual immutable bytes that publication copied to the native public R2 bucket; the healthy download matched the uploaded PNG exactly. No real charges, hosting or external maps provider.
- Separate signed-out Chromium 141, 390×844, mobile/touch emulation and JavaScript disabled, reduced motion preferred. Chromium CDP set 350 ms latency, 32,000 B/s download and 16,000 B/s upload; these are lab settings, not a measured real reference phone/network or a performance budget. The single known optional cover fetch was held at the browser boundary and then deliberately failed; the guest HTML remained HTTP 200 and byte-identical.

## Observed result

1. Before the held cover was released, the guest could already read the invitation title, event date, venue and visible ceremony, and find the separate **Get directions** link.
2. After deliberately failing the cover fetch, the same essentials remained usable. The browser showed a broken-image indication plus the author's alt text; no replacement image or responsive derivative is claimed. There was no horizontal overflow, signed-out session cookie, or disclosure of the hidden ceremony. The paid HTML had no script, audio, video or canvas.
3. Ordinary keyboard Tab reached **Skip to invitation**; Enter used the native anchor. The next Tab focused **Get directions** with a visible solid 3px outline. Enter navigated to the authored HTTPS destination intercepted by the local fixture; no real navigation request was made to a map provider. Separate contact/share controls were not exercised.

## Requirement reconciliation

- [AT-F03](../registers/scenarios.csv) specifies no JavaScript/WebGL, loss of graphics context, optional-asset failure and slow reference-device behavior. This is direct local evidence only for JavaScript-off and delayed/failed optional cover on the existing paid Naadu HTML, a native skip anchor and the directions path. The renderer is static: graphics-context loss and animated-opening Skip are inapplicable to this fixture, not proven for animated demos or other customer templates. No agreed reference phone, physical browser/network, or throttling thresholds were verified. D23 remains Open in the [decisions register](../registers/decisions.csv).
- [AT-F04](../registers/scenarios.csv) is instead reduced motion, muted entry, interruption and audio lifecycle. The fixture's lack of motion/audio does not exercise those behaviors. Existing compiled-demo reduced-motion/Skip checks remain scoped, not evidence of muted/background operation across animated templates or during template changes. [REQ-024](../tickets/REQ-024.md) remains a separate motion parity gate.
- [DEV-05](../tickets/DEV-05.md) concerns optional event blocks, including visibility persistence and informational tickets not creating checkout or attendance access. The [current schema](../../../workers/shared/invitations.mjs) enumerates text, image, text-image, schedule, story, dress-code, travel, gallery and note. The prior Classic Ivory slice verifies hide/republish/re-show for one gallery; neither that nor this cover-delivery fault proves the full banner, ticket/performer/guest/rules, countdown, multiple-venue or gift-link scope. No ticket feature/policy is inferred.
- [REQ-062](../tickets/REQ-062.md) gets narrow keyboard directions/skip and script-free guest evidence; [REQ-038](../tickets/REQ-038.md) gets alt preservation/essential usability after failure, not image variants or fallback artwork support. Full editor keyboard, AT/screen reader, physical touch/low-bandwidth phone, camera denial, localized consent and the separate Photo Studio private-manual-request path were not run. This one guest HTML contained no code that could load matching.

## Command and evidence identity

The opt-in probe extends the committed [catalogue browser fixture](../../../tests/catalogue-owner-browser.test.mjs) with documented synthetic media limits and a local public bucket adapter; it does not edit product runtime. An initial setup-only attempt correctly failed closed because the payment-only harness did not provide an upload policy. The successful rerun configures that local fixture only.

```sh
d="$PWD/../tmp/paid-guest"
mkdir -m 700 -p "$d/cache" "$d/runtime"
TMP="$d" TEMP="$d" TMPDIR="$d" XDG_CACHE_HOME="$d/cache" XDG_RUNTIME_DIR="$d/runtime" \
  PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium \
  node --test --test-concurrency=1 --test-timeout=175000 \
  --test-name-pattern='AT-F03 paid guest essentials' \
  tests/at-f03-native-paid-guest-progressive.probe.mjs
```

1/1 diagnostic, zero skips; 18.15s case, 27.15s command. Probe Git blob `71fe22ac1b9c6400e1fbc92ce8d1ea96565ecb92`; log SHA-256 `5ef524bfb87b4df9ebb1869f877f33594bc9fae953f46a99a117ca68ef20e917`; visually reviewed guest screenshot SHA-256 `e5b63203e76da49e6a8c2e50c1e8ba4dbbeb7d4e9101aa59d988b10795b599e6`.
