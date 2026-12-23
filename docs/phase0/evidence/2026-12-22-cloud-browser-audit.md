# 22 December · Cloud build and browser audit

Local audit only. The input was a hash-verified runtime/test overlay on the exact base archive, not a full review-tree checkout; documentation-only differences were excluded. No production deployment, credentials, customer files, or live payments.

## Initial review target: 8816ede2eb691a264391e4e9a430b086e114e1e8

- Base archive was verified as the exact e1bb23b tree with 3,853 blobs. The 107 scoped overlay blobs matched the review target; 239 doc/template-only changes were excluded.
- Astro build: 42 pages. Node/Workerd/Studio: 119 checks passed (49 customer, 9 review/boundaries, 61 studio), no failures or skips.
- Initial Chromium groups: 19 passed, 9 failed, two Classic cases without a terminal result before the 220-second template-group cap. The two tests without outcomes are not skips or passes. Core customer group: 9/9. Catalogue: 7 passed, two timing failures. Template group at cap: 3 passed, 7 failed, two unresolved. Older, stale selector failures remain in this historical run rather than being retroactively changed.

## Unchanged serial carousel comparison

At phone/browser automation speed, auto-rotation advanced about 1.79 cards after the 10-second sample on the review target, below the assertion of more than 1.85. Hover and resume passed the serial retest. Both cases passed once on exact e1bb23b built separately in the same Chromium, with one worker and unchanged thresholds.

The emitted homepage HTML and all 39 actual same-origin resources in the failing trace matched exactly between builds. The carousel code, CSS and spec also matched. Keep the timing failure open; the sample is not evidence of a code or asset regression and does not justify lowering the threshold.

## Follow-up target: 4ac96c08d80a78612d1cab05fdba00aa9264d200

- Scoped full Astro build: 42 pages in 5.57 seconds from 483 verified Git inputs plus two verified unchanged shared Worker modules.
- Targeted serial Chromium: one passed, one failed, zero skips. Chandni's drag, timing, book controls, keyboard and scroll behavior passed. Classic's 390px monogram, ticking countdown, initial peel/spring-back and keyboard opening worked. Mid-turn regrab still failed at its actual motion assertion: a prior sample of -14.6° versus -5.3° at the second drag. It was not the earlier missing selector. Later Classic assertions were not reached. Instrument actual pointerdown and immediate transform before changing motion or the test.
- Do not claim physical-device checks, the entire current browser matrix, hosted behavior or release acceptance from this run.

## Classic regrab: deterministic fixture follow-up

The initially failing run sometimes hit the figure caption rather than the visible book. The trace showed more than 400 ms between the mid-turn read and the mouse-down command, enough for the sampled animation state to become stale. The corrected test checks the visible book hit, controls the browser clock during the genuine mid-turn pointer gesture, and asserts that the angle does not jump when the drag starts. No product code, easing, or thresholds changed.

The full focused 390px scenario passed twice in serial Chromium (30.9 and 34.7 seconds), including the original slow peel, keyboard, regrab, scroll and visual drift assertions. Keep the original failing trace and the other suite outcomes above. This is not a physical-device test or evidence that all designs pass.

## 7:45 PM IST audit continuation

Four serial cases against the 23f47a6 Classic and Chandni route bytes failed. Chandni referenced a removed hero button and duplicate monogram; Classic referenced a venue under its former hero parent and exposed a real focus loss when the cover hid. The focus change records focus before hiding the cover, then moves it to the visible invitation heading. The new 390px focused keyboard check passed on a 42-page local build. The older combined scenario's later replay step remained blocked by its hidden control; retain that scenario and the other unresolved checks. No release, full browser matrix or physical-device sign-off.
