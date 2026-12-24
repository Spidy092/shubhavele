# Ordinary customer Naadu pending-claim/account-switch recovery (2026-12-24 UTC)

**Source-only defect correction** for the actual ordinary customer invitation editor, not Save-the-Date or Studio. Scoped current main baseline 647d00d98433b370e3acdca7922580e9e8bc7804; exact old guest editor src/studio/guest-naadu.js blob a18b9bc2d232fddfd14c84b8c1c7315d4cc012c1. Actual normal app JS e79b980b673a772f141e185dbae3224de6162480, current app stylesheet deb4651e1625dd5810a007adf7eb5b12e9e3e0ed and actual application Worker index 8904f827c867fbf3b9ba8536ba52a2f77b602bb0 unchanged in scoped native fixture. No shared application, auth, schema, renderer, payment, Studio or hosting changes. No live action or real customer data.

## Actual reproducible defect

1. Create ordinary local Naadu draft with fictional names, a ceremony, enabled custom section and hidden duplicated copy. Preview: enabled text appears; hidden copy does not.
2. Via actual normal account form, verify/sign in synthetic A, explicitly claim. Native D1 commits one invitation; browser response deliberately held.
3. In a second real browser tab using same-origin cookie jar, sign A out using normal app and sign B in. Return to first tab. Baseline showed A's private title "Private Naadu draft A" despite actual current account B. Old source also trusted cached panel owner during acknowledgment/local deletion. Actual native RED: 0/1, 8.30s, expected blank vs prior title visible.
4. Account-bound data must stay concealed regardless of stale response or offline auth check. Keep durable local pending ID/content; allow only same actual verified account to recover/retry; never clear pending just because cached session display says A.

## Narrow correction

Only src/studio/guest-naadu.js changed at runtime:
- Suspend cached identity and conceal account-bound form, ceremony/section data, preview and photos immediately on focus, hidden/page cache transition, pending storage update and session reassociation; use same-origin no-store current normal Better Auth session to reverify pending owner. Session unavailable/different account leaves content masked and pending copy untouched. Same verified account can rehydrate it; no anonymous/different-owner override.
- Before removing pending browser copy after successful native server receipt, verify actual same verified account within existing local storage lock, not only cached panel identity. Different account/uncertain fetch keeps durable pending ID. UI distinguishes confirmed server receipt requiring account confirmation vs unconfirmed save. Existing idempotent local claim protects retry.
- Preserve original optional sections and hidden duplication, ceremony functionality, source art, existing text-preview behavior and normal app navigation. No implied photo upload or publication. Existing local-only photo helper unchanged.

## Actual executed evidence

Use existing project dependencies and build normal app source. Then run:

```sh
GUEST_PENDING_CAPTURE=/tmp/guest-pending-captures \
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
node --test tests/guest-pending-account-recovery.workerd.test.mjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test \
 tests/local-claim.test.mjs tests/guest-merged-responsive.browser.mjs \
 tests/hidden-duplicates-publish.browser.mjs
```

Author exact local results:
- New real native Workerd/D1 + Chromium two-tab regression **1/1 passed, 0 skips, 9.61s**. Actual ordinary password sign-in, actual different-account switch while first native claim response delayed, title/name/ceremony/section/photo DOM and prior iframe concealed during and after response, local pending copy exact retained, failed current-session fetch leaves it masked, exact same-owner recheck restores draft and hidden duplicated content. Retry returns same account invitation (one row A, zero B), local storage cleared only after live same-account confirmation. Normal saved invitation editor opens via exact account link; D1 original hidden section and ceremony intact.
- Adjacent exact local claim, guest responsive and native hidden duplicate publish tests **5/5 passed, 0 skips, 12.10s**; normal preauth text preview wraps and has keyboard focus at 320,360,390,768,1440; native invitation V1/V4 hidden duplicate behavior retained.
- Existing exact browser specs guest-naadu.spec.ts and guest-storage-warning.spec.ts **7/7 passed, 16.3s** using scoped actual app static build + existing synthetic browser responses (blocked storage/locks, local reload, quota warning truthful, lost-response retry). No modifications to these existing tests/helper source. No external requests, real camera, provider email, customer data or production/payment state touched.

Actual fictional screenshot evidence: [prior defect](guest-pending-account-review/red-prior-account-visible.webp), [concealed before delayed receipt](guest-pending-account-review/masked-while-receipt-pending.webp), [concealed while B signed in after delayed receipt](guest-pending-account-review/masked-after-receipt.webp), [same verified A restores original pending fields](guest-pending-account-review/restored-same-account.webp). Actual native browser captures with fictional data, not mock-ups. No change to approved design, paid template or renderer. Independent review required; this is one ordinary customer correction, not acceptance of the entire product.

