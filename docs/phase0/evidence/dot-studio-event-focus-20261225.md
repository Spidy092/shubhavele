# Studio event-workspace keyboard focus — 25 December 2026

**Approved scope:** UX-01.C/E and REQ-062, actual existing optional ordinary Studio event owner page (also used by private owner evaluation). Reserved in central #111 coordination ledger. Only event-owner-page.mjs, event-owner.browser.mjs and this receipt. No changes to the approved Studio product direction, API, identity, event grants, guest release policy, data schema, booking/proof-media/other active lanes or deployment.

**Baseline RED:** Exact main b98f55c, synthetic native Workerd/D1/R2 and Chromium, keyboard Enter on selected Manage event. Actual event UI rendered, but document.activeElement was BODY instead of the opened event heading: focus() ran while event-content remained inert. Existing All events removed the prior control with no explicit focus return. Baseline focused probe 0/1, 14.655s.

**Correction:** Defer focus until the same asynchronous operation has settled and workspace inert has been removed. Check connected/visible target, same operation epoch, and do not steal focus if the person moved to a different visible control while waiting. Automatic initialization/visibility refresh does not move focus. Opening and request lookup target the actual event/proof heading. Return restores exact still-present event card action; closed/withdrawn/missing target falls back to event history heading. Restore status filter and pager context; private record pagination targets proof heading. Existing native API/state/permission behavior is preserved.

**Evidence (synthetic offline fixtures, exact source blobs):** private full Git clone unavailable; recovered source dependency closure for actual entrypoints via GitHub file reads. Main moved during testing: first four focused passes on b98f55c/1e0edf6c, then #114 changed the review dependency and #115 changed the desk dependency. Recovered exact c69e033 dependency blobs and reran all focused suites. Current parent `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`; all 60 baseline fixture source/dependency blobs verified to this parent, except the two candidate changes explicitly listed above. Current merged hosting changes do not overlap the closure. Rechecked open PR and 31 relevant active branch footprints, no candidate-path overlap. Node v24.24.0, Chromium 158.0.8127.0 via npm-distributed executable, Miniflare 5.20261210.0.

- `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium node --test --test-concurrency=1 studio-source/service/tests/event-owner.browser.mjs` **3/3 PASS, 47.282s, 0 fails/skips** on c69e033 dependency closure. Actual selected card keyboard open/back at 320/360/390/768/1440 verifies target in viewport; status filter restores focus; manual lookup focuses actual proof heading; held native response while person focuses account link does not steal focus; closed record remains historical and focus falls to history heading. Adjacent actual private manual release state and disabled feature tests also pass.
- Local-only augmented copy of existing `tests/studio-owner-evaluation-real.browser.mjs` pinned native private event test: `STUDIO_CHROMIUM_PATH=/tmp/chromium node --test --test-name-pattern='real owner evaluation private event workspace' tests/studio-owner-event-focus.probe.mjs` **1/1 PASS, 31.080s** on c69e033 closure; native secure owner creates, opens, returns and closes exact private record with focus restoration; existing no-guest-delivery/lease and five-width checks remain. Probe not committed, no other shared test file touched.
- `node --check studio-source/service/event-owner-page.mjs` and `node --check studio-source/service/tests/event-owner.browser.mjs` passed.

Developer verification of first candidate passed 4 selected tests; subsequent independent review identified the retry-focus edge documented below. Full repo check/build/CI, independent acceptance, physical devices/screen readers, actual live access and release gates remain open. No Git branch ref update or provider changes.

## Independent review correction

Agent 6 independently reran the exact first candidate cc274653 native suite (**3/3**, no skip) and found remaining recoverable 503 read failure: ordinary Manage event action was still visible and enabled, but focus remained BODY because no new target was deferred. Actual candidate native browser fixture independently reproduced RED **0/1, 14.874s**: synthetic intercept returns 503, error status shown, retry action stays visible/enabled, active element is not the retry. No live outage claim.

Narrow correction: if no deferred target, restore the former explicit-action target only after inert is lifted and same epoch/visibility/no-steal rules pass; verify connected, not hidden/inert/disabled and has a client rect. The keyboard can now retry the same read. Failed access that clears or disables the old target cannot focus it. Existing automatic initialization, exact return, successful heading, five-width and delayed no-steal tests preserved. No policy or backend edits.

Final exact source/test replay on parent fbad1ae8f9d39c810159d0aec9f75a4334860bf4, 60 baseline dependency hashes rechecked, 13 open PR and 31 relevant active branches with no footprint overlap:

- Final ordinary actual Workerd/D1/R2 Chromium suite with 503 retry regression: **3/3 PASS, 41.773s**, zero failed/skipped.
- Actual native secure owner evaluation event focus probe: **1/1 PASS, 25.039s**, zero failed/skipped.
- Both changed modules pass node --check. Final tested runtime blob `92fe7a039e3612f4885dfb6e65cdd3457549f5df`, test blob `1dcc073fd3aa138d3e61fb3a5a57266b1cd2162f`.

Superseding detached source candidate only; independent re-review requested. Full repository/release gates remain open. No branch references, production, user authorization or commercial decision changes.
