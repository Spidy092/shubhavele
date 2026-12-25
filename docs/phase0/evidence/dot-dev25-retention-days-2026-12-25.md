# DEV-25 explicit days retention in existing event costing (2026-12-25)

Owner clarified/approved days retention using visibly labelled **30-day planning conversion**, preserve legacy whole months, no invoice/spend (issue #111 8065052756). Exact base `3853a75a67c22093240b56c995664ff844e74efd`, #164 merged. Reservations #111 8065082117 and 8065141527 (superseded static test only). No provider rate invented or updated.

## Existing source connection

The previously whole-month-only pure `eventEstimate` (source blob `8ee068fd9bcc06d4e3a84e738458aec8f72c42a1`) and the existing planner source (blob `05dfd8f8c420c95238dab1f9c9227ad062ee57b7`) now support an explicit own positive safe-integer `months` **or** `retentionDays`, never both or neither. Default whole-month field preserves legacy serialization. New visible retention unit selector changes the one existing numeric field name/label on explicit change, clears numeric value, focuses that field and invalidates estimate using existing behavior; no silent conversion. The visible planning basis specifies decimal GB and 30-day approximation for days, not calendar-month billing. Seven-day engineering pilot remains separate and no implied actual allowance.

For originals/proofs, solver adds exact BigInt byte-days (`months * 30` or explicit days) across events and divides by 30 × 1,000,000,000 after multiplication by supplied microcurrency rates; ceil **once per dimension** as existing convention. Whole-month units retain previous Number conversion for exact month multiples. Display approximation cannot permit exact accumulated byte usage above safe unit range; exact numerator bound also checked. Download bytes, non-storage dimensions, explicit extra GB-month, existing rate/validity, peak calendar window, result shape and spendAuthorized:false unchanged. No authoritative price/charge or actual service operation. The existing planner calls the same function/serialization; no new route or API/auth/authority/worker change.

## Tests and measured boundary

Node 24.24.0, pure extracted exact helper declarations + eventEstimate, and retention-only UI field construction/read using a local DOM stand-in. No service module import, unrelated source execution or full client initialization. Exact original source with final new test: **2/8 pass, 6 causal red** (847 ms): explicit days, 30-day parity, mixed terms, rejection of ambiguous fields, absent retention selector and disclosure. Intermediate implementation erroneously accepted max-safe GB plus one byte-day at zero rate due floating display rounding; targeted pure test red 0/1 (637 ms). Corrected exact BigInt dimension bound rejects this while valid legacy safe usage remains.

Final exact command:

`node --test tests/studio-costing-retention-days.test.mjs tests/studio-costing-static-scope.test.mjs`

**13/13 passed, zero fail/skip (508 ms)**: eight new pure/synthetic field tests and five existing static test groups whose sole-whole-month denial assertions were updated only for superseding owner choice. Legacy month outcomes, 7-day (historical illustrative INR 1.395/GB-month gives 325500 micro-INR per 1GB/7 days for storage only), exactly 30-day parity, mixed summed once rounding, absent/both/invalid fields, large unit/rate overflow and safe old boundary, explicit selector reset and exact single-field serialization, truthful planning label. Separate deterministic pure comparison using both exact original/current solver declarations: 100/100 synthetic valid whole-month cases identical (full result JSON).

Exact final solver `408c06ced705bfc95b95e0393d355e8173715453`, planner `ca11537be66e1fb9ffa753f2861b515e82268903`, new test `26f64be37aa422547fd36cce3857ec5d0ccaa8a2`, amended old static test `685aaadbdc044ace0f43012969d2f6a9387ce096`.

Separate local Chromium **retention-only** fixture rendered exact extracted event section/CSS/field helper/retentionField/read declarations; no planner initialization, no route, all requests intercepted and zero attempted. At 320/360/390/768/1440 native keyboard unit selection cleared prior value, focused days field, emitted exact synthetic `{retentionDays:7}`; hint visible/in bounds, both controls ≥44 px, zero horizontal overflow. 320 copy-only simulated 200% text also zero overflow. This is isolated markup/retention mapping, not full connected workflow, AT/device or acceptance. Independent peer review separate.

No protected service/worker execution, actual configuration, grants/authority, trial activation or usage, billing/checkout, provider/network, production data, actual invoice/spend or deployment. No actual event quote issued; full protected planner integration and actual release/DEV-25 formal acceptance remain separate. Revert the five files only to restore #164 whole-month limitation and prior static test.
