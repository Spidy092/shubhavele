# DEV-25 event costing — honest existing static planner scope (2026-12-25)

Owner directs technical pilot configurable at 7 days / decimal 1GB / 100 photos / 1 seat / 1 project, not activation (issue #111 comment 8064058520). This narrow actual existing static planner copy is reserved #111 comment 8064414337. D19 and D22 remain separate; no commercial/provider approval.

**Current base:** `e1a1d27949d86d1fe6a6ef9e1e32bc72ae4364b7`. Tested original static source was main `eb31d6998eeb2652622494329ec813f5034c5e8b`; exact original costing source blob `d52805a7261f6dca2f7d71da8c3a6fed29c3c10b` unchanged on refreshed main. The source-quality improvement affects only the existing label and visible explanatory paragraph in the event-planning section of `studio-source/service/costing-pilot.mjs`.

## Observed limitation and correction

The current display said "Retention months" without the whole-month unit limitation. Read-only examination of the existing pure eventEstimate arithmetic in commercial-review.mjs finds its positive-safe-integer months condition and multiplication by BigInt(months), dividing bytes by 1e9 for decimal GB-months. Therefore a seven-day period cannot be represented by that field; using one month would be a different estimate. The actual planner already requires explicit dated rates and additional usage; no value assumed. It is not the separate approved pilot configuration draft.

New label "Retention (whole months)" and a static visible hint in the existing event input panel explain decimal GB, separate seven-day engineering draft, shorter-term limitation, not substituting a month, no actual pilot allowance and entered usage/dated rates only. No rate, data field, calculation, input constraint, API/worker/client behavior, access, actual trial, spend or new route changed. The proposal does not invent shorter-term arithmetic or alter the existing quote contract.

## Regression evidence

Node 24.24.0, `node --test tests/studio-costing-static-scope.test.mjs` reads exact original/candidate source as **text only**; no module import or client initialization. Baseline 0/5 (314 ms), missing whole months label, decimal unit, shorter-term separation, explicit limited scope and visible static note. Candidate **5/5**, no failed/skipped (208 ms), exact source blob `05dfd8f8c420c95238dab1f9c9227ad062ee57b7` and test `d2d78dfc9900373d4c8cf421b897b899c4908893`.

Separate local Chromium static-fragment probe extracted the exact original event panel markup and CSS (not protected route, no script). All five widths 320/360/390/768/1440 show the new paragraph within viewport with zero horizontal overflow. Synthetic copy-only font doubling at 320 also zero overflow and in bounds. All requests intercepted and none attempted. This is static visibility/reflow for the note only, not connected planner, full-layout/physical-device/AT or actual event estimate evidence. No additional source/test path or copied protected data. Independent review separate.

**Remaining:** The controller's #159 proposed configuration source shape and #160 standalone pilot planning draft do not supply the actual seven-day lifecycle/cost planner bridge. Existing DEV-25 rate/usage/term, unknown components and actual integration remain separate; no provider rates, total financial outcome, billing, live permissions, deployment or formal requirement acceptance claimed. Revert three scoped paths only.
