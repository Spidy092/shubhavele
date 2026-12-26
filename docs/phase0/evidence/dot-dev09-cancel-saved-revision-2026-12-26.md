# DEV-09 — cancellation uses the last saved booking

26 December 2026 IST. Direct main [14eba7ae](https://github.com/Spidy092/shubhavele/tree/14eba7ae8633a3cf68b130d7b36643dd538c4795), [reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8083981118), [owner cancellation decision](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064181287). Prior booking history proposal #233, prior actual ordinary #197, held #158 are unchanged.

## Source mismatch and narrow presentation change

Existing `studio-source/service/desk.mjs` base b210466bf4b82ddada1418a51f802fbbb93dfe56, office editor cancellation hunk L1248–1257: the user can edit unsaved ceremony fields and separately enter cancellation reason. Existing confirmation only asked "Cancel this booking and release the crew?" even though the cancellation request sends only reason/state/expectedRevision. Exact existing worker a1e13c2aaed5e42a015be039ea1ec1222fd523c1 L371–388 preserves the previous saved start/end, crew and details including external deposit reference/terms for terminal cancellation. Approved owner policy releases recorded availability, retains history and reference, no collection/refund. Unclear wording can imply unsaved draft edits are included.

Candidate desk 8576547aedb08a70e5604549389c3ff3ded3d122 changes **only existing cancellation form hint/confirmation wording**. Visible hint and button description explain last saved revision, unsaved edits not saved, recorded availability released, saved time/crew/terms/external reference retained, no collection/refund. Existing required reason, confirm/dismiss branching, saveBooking body, receipt, history, editor state, schedule/crew logic and server unchanged. #233 history append and #158 held calendar opener are different hunks; no repeat of previous tests or checkout/payment/permissions.

## Actual focused browser causal receipt

New `studio-source/service/tests/booking-cancel-saved-revision.browser.cjs` 6b8243b16afde310c0eae6fbf839d4059ea94abf. Actual Chromium rendering exact office markup/style/script from deskPage, **intercepted fictional read-only GET response DTO** (existing confirmed revision and project context), not actual application Worker, identity, permission, persisted DB, or operator access proof. No actual cancellation submitted: test explicitly dismisses confirmation, every non-GET/external/unexpected attempt blocked. No provider, role/grant or actual booking data. Scratch-only approved execution.

Node24.24.0, Playwright1.65.1, pinned local Chromium158.0.8127.0 (@sparticuz/chromium158.0.1). Same test command `PLAYWRIGHT_CHROMIUM_EXECUTABLE=<local existing Chromium> node --test studio-source/service/tests/booking-cancel-saved-revision.browser.cjs`.

- Exact baseline 0/1 (3.176s test, 4.650s process): actual confirmed editor loaded, unsaved end/crew/terms/external reference and reason edited, keyboard confirmation dismissed, old prompt did not match "last saved booking".
- Candidate 1/1 PASS (1.575s test, 2.650s process), zero fail/skip/cancel. Actual keyboard Enter opens confirm; copy accurately states old saved booking and no unsaved edit persistence. Dismiss leaves changed unsaved end, photographers, terms, reference, reason and existing confirmed history untouched; fictional record immutable in fixture, zero non-GET/unexpected requests, zero page errors. Visible hint at 320/360/390/768/1440 with no horizontal page overflow. Source syntax check passed. No actual cancellation, released availability, write, refund, authorization or hosted acceptance tested.

Formal DEV-09 acceptance remains open. This is narrowly verified presentation only. No Git publication or main merge at developer verification.
