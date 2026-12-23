# REQ-084 · An active invitation has no owner event-status control

[REQ-084](../tickets/REQ-084.md) and AT-E07 call for an owner to mark an event postponed or canceled and intentionally publish the guest update. Guest wording, date, countdown, calendar and venue should agree with the published event state without changing the permanent URL or paid hosting term. The ticket is P0, baseline Pending, earliest acceptance Phase 4; REQ-009 and REQ-054 are predecessors, and D05 owns hosting decisions.

## Exact local observation

Chromium 141.0.7390.0 loaded the compiled owner page `/app/?invitation=<fixture-id>` from review revision [cf05884](https://github.com/Spidy092/shubhavele/commit/cf058845fe6af2ffb10ad046a858301301ad7d6c). The Astro entry and loaded Studio module were checked against Git blobs `4cc95bbed72ed20d0e42588ad5bfbfcab1574369` and `4f54a3177c054870b01748c9a281bc1e190d45bf`. The authorized-owner and publication read responses were synthetic. The fixture presented an existing, entitled invitation with a same-origin permanent guest link. API writes were forbidden and none occurred.

| Viewport | Baseline reached in compiled owner UI | Event-state actions found | Outcome |
| --- | --- | ---: | --- |
| 320 × 568 | “Edit invitation”; saved 4 April 2027, 16:00, Synthetic Hall; visible “Open permanent invitation” and “Republish saved changes” | 0 | Failed at the intended owner-control assertion |
| 390 × 844 | Same saved fields, active same-origin permanent link and republish affordance | 0 | Failed at the intended owner-control assertion |

Both browser cases initialized without a page error. The resolved guest link was checked as an absolute URL on the same origin with the fixture's exact existing path. The rendered owner accessibility tree and visible actions included the current date/time/venue and republish affordance, but not an event status, postponement or cancellation action. The checkpoint expected an actionable control and got zero (Playwright exit 1, 2 failed). This is missing pending implementation, not evidence of a newly introduced regression or a defect in a hosted payment/term. No publish, unpublish, checkout, auth provider, or external request was exercised. No test was added to the default runner. Existing official AT-E07 status is unchanged.

To reproduce, load the compiled owner route with a read-only authorized fixture supplying its saved draft, an empty preview/order view, and publication status `live`, `entitled: true`, and a same-origin immutable guest path. Assert the saved schedule, venue and active link first. At each viewport inspect actionable controls and keyboard/accessible names for an independent event-status or postpone/cancel action. Present-only payment/publication controls do not satisfy the checkpoint. Do not place an order or submit publication to run this probe.

## Safe next slice

Start with the direct owner’s private draft and saved event state, separate from payment, publication and hosting state. Keep the existing scheduled case intact. Then prove, using one synthetic direct invitation and explicit republish, that an approved guest notice replaces stale date/countdown/calendar/venue information as applicable and keeps the same URL and existing entitlement. Check that private edits do not change what guests read before republish. Product must approve the intended notice and affected calendar function behavior; do not derive cancellation billing, expiry or grace/retention from the chosen event state. D05 term decisions and separate Capture/guest-access effects remain outside this slice. Full AT-E07 acceptance still needs actual published-output verification.
