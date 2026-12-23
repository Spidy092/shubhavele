# Payment return: hold checkout until the existing order is checked

Scope: bounded owner-dashboard behavior for [REQ-045](../tickets/REQ-045.md), at review base `378f51fb061a9d9401a65736d6259c489679c418`. No Worker, offer, checkout initiation, routing or merchant settings changed.

The old screen could show Resume existing checkout when a customer returned with an unpaid order, while waiting for the initial preview/publication reads. A cooldown (429) also left a recorded Paid order looking open, and a gateway outage (503) said the feature was not enabled. The studio now holds checkout before the first editor render on an unconfirmed return, then reads the same saved order once when a provider check is throttled or transiently fails. Recorded Paid restores the confirmed state without reopening checkout; when still unresolved, Check payment status stays available and checkout stays held. An unfinished check does not change a different invitation after navigation.

- The original studio failed the cooldown and 503-message tests. The first readback patch also failed an independent compiled Astro check: when the initial publication response was held, Resume remained visible before any status POST. The revised fixture controls that gap, checks the later 503 and successful same-order verification, and asserts no checkout write or SDK load.
- **16/16 Chromium dashboard tests** passed on the compiled Astro app shell, with no skips. An independent run also passed all **3/3 targeted cases**: cooldown readback, the explicitly held initial publication read plus 503, and switching invitations mid-check. The sandbox API responses in these browser cases are fixtures.
- `node --test tests/customer-journey.workerd.mjs`: **1/1** existing native fixture passed. Repeated owner verification returns 429 during cooldown while GET still returns the previously verified paid state, using local Workerd/D1/R2 and a synthetic provider.
- The independent composed compiled-catalogue checkout also passed **1/1** with the exact revised JS: real local Workerd plus a synthetic Cashfree return, verified payment and frozen signed-out publication. An earlier slow attempt was interrupted before checkout and was not counted.
- `node --check public/app/studio.js` and `git diff --check` passed.

Actual Cashfree TEST and hosted callback delivery, declines/cancellations, refunds/disputes, production launch and physical-device acceptance are not claimed by this test.
