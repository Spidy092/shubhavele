# Owner preview withdrawal · independent native red-to-green

This records a scoped browser recovery for the owner control missing in the [AT-B03 access test](2026-12-23-at-b03-native-preview-access.md). It does not edit any acceptance row, decide D17, enable sharing, or claim hosted or release acceptance.

## Before and after

- **Baseline:** [`d2c740d4177492eed6b819662524703f286c6a2b`](https://github.com/Spidy092/shubhavele/commit/d2c740d4177492eed6b819662524703f286c6a2b), all 499 relevant input blobs exact, Astro 42 routes, served JS `6ea4769b8cb7420ce33b74f936335ffa93519d6b`. The actual owner had two openable, authorized, active share links and one expired row with no controls. Both active links and reviewer images worked. A ready active row had **Copy link** but no Withdraw link. The native test therefore exited 1 (0/1, no skips; 25.87 s case / 29.17 s process). Before rethrowing the strict UI failure, the same legitimate owner used the existing documented API on that known grant: `200 {revoked:true}`; reviewer HTML and image then returned 404/no-store, with sibling frozen bytes/expiry, owner private draft and three grant slots unchanged. Baseline probe Git blob `994543a3d8696bf26e8bb5a1ba7c3a2d9a0f521b`; raw log SHA-256 `e38164ac28647742443a5a593f44aa40000bf1d2d3c94c61f62f4830b236496c`.
- **Independent retest:** [`86625b6467e1ecf4f6ceb419f7b15f87c41f6a81`](https://github.com/Spidy092/shubhavele/commit/86625b6467e1ecf4f6ceb419f7b15f87c41f6a81), all 499 committed preimages verified. Applied the exact isolated product/test candidate, patch SHA-256 `4149fb420b06ea5125efb1654f2ebf1f2a0b830550d233a54fa59fb185183de2`. The actual fresh Astro build produced 42 routes; served JS `6feee2e799d29b1b415a92f0f535e9da848fb052`, HTML `3c9a102180e6aaca63db2e780eba954077eeb13d`, unchanged CSS `d07285d0847ace30119d782dbc56cdb7e3cd8a05`. The native Worker remained `299c443e4ae1efd82886eb2fa547731c9eb2b561`. This evidence attributes the green state to the exact overlay, not a floating branch.

Both cases used Chromium 141.0.7390.0 at 390×844 CSS pixels, Node 24.24.0 and native Workerd/Miniflare, four exact migrations and disposable D1/R2. A fictional verified owner and an explicitly invited verified reviewer used genuine Better Auth with captured local mail and one generated 1×1 PNG. Existing verified-email test policy, three slots, fixture clock only. No live account or recipient, provider, payment, publication, external fetch or real email.

## Exact green observations

| Check | Result |
| --- | --- |
| Active/inactive and confirmation | One visible **Withdraw link** per active row; expired and confirmed-withdrawn rows present no Open/Copy/Withdraw action. Cancelling A's confirmation sent zero DELETEs and changed nothing native. |
| A: known pre-commit failure and deliberate retry | First A DELETE encountered an injected 503 before forwarding to native storage. Row-local uncertainty was visible, A was still authorized and both grants unchanged. The owner's deliberate retry produced two client attempts total, exactly one real A mutation and focused the withdrawn row. Subsequent recipient HTML/media were 404/no-store, while B's exact bytes, PNG and expiry and owner draft/private preview stayed unchanged. |
| B: the native write committed, but its browser response was lost | One real B DELETE returned `{revoked:true}` at the backend; the fixture withheld only its browser response. The UI sent an owner-list GET after that write; the test held the exact response with a positive **same B grant** `revokedAt`. While that truthful readback was held, the owner UI did **not** show a withdrawn claim. After release the row reported withdrawal without another DELETE. The recipient's same known HTML/media and the owner's shared route were denied, with other row state and the same three slots intact. |

```sh
TMPDIR="$PWD/../tmp" ./node_modules/.bin/astro build
TMPDIR="$PWD/../tmp" PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/installed/chromium \
  node --test --test-concurrency=1 --test-timeout=175000 \
  --test-name-pattern='native owner Withdraw link' tests/owner-preview-withdraw-native.probe.mjs
```

**1/1 passed, 0 skipped** (61.63 s case, 63.85 s process) on 23 December 2026 at 00:58 IST. Exact opt-in probe Git blob `509859196744bc8663dcad04f5d0a52383d80336`; raw green log SHA-256 `a4112f7b359bd5002b17b1edac18a541f49f7b29868ce17bf8f7f728f9bd182e`. Zero browser errors or outbound requests in the independently measured paths. The new focused product test in the candidate patch is not the same as this independent native case.

This verifies one verified owner's existing per-link workflow locally, not a new issue policy or credit rule, nonverified/delegated actors, hosted cache behavior, previously downloaded copies, physical or other-browser testing, or formal [REQ-023](../tickets/REQ-023.md)/[DEV-02](../tickets/DEV-02.md) closure. The design/change is bounded to the pre-existing owner grant operation.
