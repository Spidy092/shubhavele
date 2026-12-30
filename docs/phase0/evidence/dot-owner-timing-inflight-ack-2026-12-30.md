# Ordinary owner native timing integrity · Held ACK and ceremony redraw

30 Dec 2026 IST. Exact #111 reservations [8212007940](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212007940), [8212052524](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212052524), [8212222834](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212222834). Two causal current native defects plus adjacent ordinary event-date input guidance caught during combined verification. Narrow existing signed-in owner Studio only; no model schema, authority, backend, transport, provider, payment, formal-candidate policy or live change.

## Causal red

- Exact direct main a030ec1eb279acbf6b31abd36c68e1f4f342475d, ordinary Studio preimage 17313f6cdf6635de16412c6b057944bfe4c0d607. #680 NEVER MERGE [CI52693044271 job163074156186](https://github.com/Spidy092/shubhavele/actions/runs/52693044271/job/163074156186) actual **0/2**. Real earlier title PUT committed in disposable current native D1, browser response held. Real Chromium partial Delete of previously valid event/ceremony time produced value "" and badInput=true, model retained last complete value as #637 intended. Releasing older real ACK showed "Saved" for both, receipt transitions=[Saved], native partial still true, only prior title/version write. False saved caused by model comparison alone, not actual erase in this case.
- Same exact unchanged Studio baseline #680 [CI52693328494 job163075082369](https://github.com/Spidy092/shubhavele/actions/runs/52693328494/job/163075082369) actual **0/1** added adjacent ceremony date alone. Existing saved ceremony date 2027-02-03, optional time blank; native partial Delete yields value ""/badInput true, zero immediate writes; actual Add another ceremony redrew inputs and released one PUT, persisted version3 date="". Genuine date erasure from invalid input even after earlier time-only correction.

## Exact correction

#682 base 28dff07f85bcd42692d26e8036adf751fa5989b8 (Studio preimage byte-identical), final source-only candidate 9641b49d5626e270461b1664af1eee0df65e223b. Four exact disjoint existing Studio hunks:
1. Post-ACK compare includes current ordinary native date/time badInput, so prior valid response acknowledges its version but cannot clear pending invalid input or falsely report latest Saved.
2. Existing owner ceremony change retains last complete date **and** time on native partial segments.
3. Existing ceremony structural guard blocks Add/Move/Remove redrawing an incomplete date or time; existing validation guidance focuses invalid field; deliberate whole blank/valid correction and later structural changes work.
4. Existing top-level date keyup now also forwards ordinary native partial badInput when no input/change event emitted; original formal and deliberate blank recovery preserved.

Exact source/test blobs:
- `public/app/studio.js` `885f9f762f4358983354a998e523853141410ff5`
- `src/pages/app/index.astro` `f374db0e08a934f2cbe59bbdb8fabba6f3a5a01c`
- `workers/application/index.mjs` `c014a37f63d7aab95679b502acd9146cfff3f486`
- `workers/shared/invitations.mjs` `11b39107850e47b1b76f49031991f0575ecd19ce`
- `package-lock.json` `7d0ea766868447205925898ca2dcd6b8c37f4f70`
- `tests/customer-owner-timing-inflight-ack.browser.mjs` `b51a0e722f71ec38edabb690cfe5e7a7387c103b`
- `tests/customer-owned-date-correction-new.browser.mjs` `cf509a92d4683c9033dc5b5f4cee5b2d3b13759b`
- `tests/customer-ceremony-date-validation.browser.mjs` `5ade877ab112098d47a76d4a14456dcf2d470018`
- `tests/customer-owned-time-native-partial-recovery.browser.mjs` `0ed25fbf5a118059b68fbf9d06c141099315d219`

## Native green and retained residual runs

Actual locked Node24.24.0, Chromium 390×844, fictional verified owner through capture-only local email, actual application native Workerd/D1/R2, compiled ordinary apex-primary local app, no external egress, real customer/provider/media/payment/deployment. Holds previous committed response in browser route only, not a fabricated successful HTTP response.

First combined corrected #683 NEVER MERGE [CI52693778655 job163076569142](https://github.com/Spidy092/shubhavele/actions/runs/52693778655/job/163076569142) on Studio5af19abd **8/10 pass**:
- Both real prior event/ceremony time ACK cases passed: older response receipt becomes Not saved, transitions Unsaved changes then Not saved, no Saved while native badInput, exact prior persisted date/time retained, one subsequent valid correction PUT and deliberate blank PUT, selected same saved draft reload.
- Previously blank ceremony date partial '1' while old ACK held also passed with same no-false-receipt/version behavior. Structural date Add/Move/Remove while incomplete blocked, 0 writes; exact confirmed date/version2 retained; valid leap date correction and subsequent Add/Move/Remove then deliberate blank each acknowledged exact transitions.
- Existing prior #637 three native event/ceremony/structure time tests 3/3 and top-level date 1/1 passed.
- Two retained failures: separate prior ceremony-date test missing designated LOCAL_CHROMIUM variable, failed before actual browser launch (verifier env only); new previously-blank top-level date native partial '1' exposed badInput=true but existing keyup only recovery did not set aria-invalid before ACK. This is direct actual UI defect discovered in expanded case; fixed only fourth hunk above, assertions unchanged.

Final exact residual #683 verifier 30b39c544701e90791ea766ffef82ec5cfe3b02a [CI52694377364 job163078527939](https://github.com/Spidy092/shubhavele/actions/runs/52694377364/job/163078527939) actual **3/3 pass**, no fail/skip/cancel:
- Native previously blank top-level date partial '1' now immediately tagged invalid; held prior real ACK transitions Unsaved changes/Not saved, no false Saved, zero additional writes while invalid, exact deliberate 2028-02-29 and later blank persist.
- Existing original top-level date and separate ceremony date regressions 2/2 pass using actual designated Chromium.
- Full Astro check 1281 files 0 errors/0 warnings and full build 42 pages. Exact final residual rerun only changed top-level date hunk + missing adjacent fixture; remaining eight cases verified against preceding same ACK/ceremony product hunks and same test blob, no unrelated rerun. Ten unique bounded cases demonstrated across both recorded corrected executions, not claimed as a single 10/10 run. Ordinary no-new-authority boundary unchanged. Formal acceptance/controller independent review pending; no hosted or physical-device test.
