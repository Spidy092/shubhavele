# DEV-09 · Studio booking deposit references and confirmed receipts

25 December 2026 UTC. Source-only candidate based on main `b98f55c901ab30599a2a3f4b06324dca464b2d53`, coordinated in [#111](https://github.com/Spidy092/shubhavele/issues/111). Developer verification only; independent review, broader acceptance and hosted release are outstanding.

## Existing contract and verified gap

[DEV-09](../tickets/DEV-09.md) requires external deposit references and preserving cancellation audit and agreed terms. The current booking Worker already accepts optional validated text `depositReference`, clears it when an empty string is explicitly submitted, preserves it with other details on terminal changes, and writes immutable revisions with actor, resource, authorization and concurrency checks. It does not collect or refund payments. The ordinary `/desk/operations/` form omitted this field; the lost-response recovery comparison also omitted it. A successful write awaited calendar and history reads before reporting success, so a failed read could leave a stale mutation form and report the read failure in place of the confirmed-write receipt.

The new isolated Chromium test reproduced the missing input on exact main: expected one ordinary booking field, got zero (RED 0/1, 7.72 s). The source was read from the pinned Git tree; all unchanged source, test, D1 migration and brand fixture blobs were verified against their Git object hashes.

## Change and boundaries

- Expose the existing optional text reference in the booking editor, with a persistent accessible label and an explicit no-payment/no-bank-or-card-data hint. Closed bookings display the current recorded reference and terms.
- Match stable booking receipt actor, project, revision, state, reason, UTC interval, crew and submitted details, now including external deposit reference, before confirming a direct receipt or the existing readback recovery. Do not replay a write.
- Distinguish confirmed mutation from following reads. Remove the stale mutation form immediately on confirmation; if subsequent calendar/history refresh fails, show confirmed action plus a truthful refresh warning. The existing API authorization-failure root clearing and epoch guard remain in place.
- No booking permission, schema, router, feature flag, provider, payment, fee, production or commercial policy changed. Existing reservation, cancellation and time-zone rules remain. No new financial or identity authority.

## Developer verification

Node `v24.24.0`, exact Studio lockfile dependencies including Miniflare `5.20261210.0`, root-pinned Playwright `1.65.1`, scratch-only packaged Chromium `158.0.8127.0` from `@sparticuz/chromium@158.0.1`. The system Chromium wrapper's target was absent; the official Playwright browser download returned HTTP 403. The alternative was used only in the temporary fixture, never added to repository dependencies. Tests reached the ordinary local Workerd route with disposable D1, fictional verified identities and fixture Studio/project records; outbound service rejects outside traffic. No live owner data, Web payments, provider changes or migration deployment.

From an authorized checkout with repository dependencies and readable Chromium binary:

```sh
node --check studio-source/service/desk.mjs
node --check studio-source/service/tests/booking-deposit-receipt.browser.cjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test studio-source/service/tests/booking-deposit-receipt.browser.cjs
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test --test-concurrency=1 studio-source/service/tests/operations.scope-time.browser.cjs studio-source/service/tests/operations.browser.cjs studio-source/service/tests/tenant-workerd.test.mjs
```

- Exact final candidate booking test: **1/1 passed, 0 skipped**, 35.80 s. It exercised create and exact readback after lost acknowledgement; mismatched stored reference must not confirm; edit followed by failed calendar refresh; cancellation preserving external reference, agreed terms and history after failed history refresh; terminal delivery after lost acknowledgement and failed calendar refresh; no duplicate mutation (six actual writes); and no horizontal overflow at 320, 360, 390, 768, 1440 CSS pixels.
- Existing scope/time Chromium test and tenant Workerd suite **10/10 passed**, including membership/tenant separation and conflict/cancellation atomicity. The first broad serial candidate run additionally timed out at the unchanged browser test's six-second wait for `#3 · cancelled` after loss of cancellation response; its overall total was 10/11, 0 skipped.
- The exact original baseline broad operations browser rerun passed **1/1** (34.44 s). The candidate broad operations browser rerun, unchanged test and same candidate source, passed **1/1** (58.89 s), covering existing lost cancellation ACK recovery and the rest of its actual Studio workflow. The first timeout's cause was not established; do not silently discard it or infer that it was a pre-existing product defect. Repeat the integrated suite independently.
- Both source and test syntax checks passed. This was an exact-sourced isolated Studio fixture, not a complete Git checkout. Full repository build/check, five-width screenshot approval, accessibility review, production grants, and hosted owner/Studio journeys were not verified.

Tested candidate desk blob `ab0b4dc0bdd039d4e12e46d7bdd9a4493439c321`; focused test blob `2cb819ce5a9784942688a9ac434898ddf6956ddc`. Rebase/retest against current main before merge if it advances. No shared tracker or acceptance state changed; independent reviewer should verify the exact diff and rerun the broad and focused suites. Roll back simply by reverting this scoped source/test/docs commit; no migration or data rollback applies.
