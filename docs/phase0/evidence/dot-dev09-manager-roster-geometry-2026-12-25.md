# DEV-09 long roster checkbox geometry · 25 December 2026

Exact main `e5e21828889f5fec33f436aa17e7835d215e145b`, existing merged #173/#175/#177. Controller-approved separate CSS leaf [#111 8066849561](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8066849561). Original measured observation from distinct #187 designation focus candidate; this branch starts from current main, not #187, and touches neither #187 designation callback nor held #158 calendar opener. 31 initial, 32 final direct open PR file lists only intentional same-file disjoint #187/#158. Existing DEV-09 owner-approved role/cancellation/fresh approval and actual booking workflow unchanged; formal broader acceptance remains open.

## Observed UI defect and exact fix

Existing office checkbox CSS specifies width/min-height 20px, but parent fieldset label is flex with a long wrapping account identifier. Native checkbox shrinks in the main booking editor. Actual synthetic current-main ordinary manager desk `/desk/operations/`, exact prior existing manager fixture setup, long mixed Kannada/English fictional account identifier, no booking mutation or new role test. The associated label still offers sufficient target area, keyboard toggling works and no page/card overflow, but native checkbox is visibly compressed and focused glyph hard to see.

**Only one CSS declaration** immediately adjacent existing office checkbox rule: `.studio-office #editor fieldset input[name=crew]{flex:0 0 20px}`. Actual generated crew checkbox name is crew and parent is editor fieldset; neither generic checkboxes nor other office forms/page styling affected. Preserve existing width, height, margin, label wrap and focus styles; no DOM/JS/API/worker/role/receipt or other changes. Exact main desk preimage `18d5fefa0bd09fa41db9c68a0c5fb6259225ca28`; candidate `707923ff37062a8b1e6fdda47cb8552903c3b473`, new test `283d5bb3abe6d7c07ee52c73eb571ec2b0695fe4`.

## Native local red → green

Node24.24.0, existing locked Miniflare5.20261210.0, Playwright1.65.1, scratch-only Chromium158.0.8127.0, actual Worker route and disposable native D1 with existing synthetic manager designation as fixture precondition. No authority tests, real memberships, provider or financial actions. `PLAYWRIGHT_CHROMIUM_EXECUTABLE=<pinned scratch Chromium> node --test studio-source/service/tests/booking-manager-roster-geometry.browser.cjs`.

Initial fixture baseline measured the first four widths before 1440 resize left focused element outside viewport; fixture-only correction scrolls existing checkbox into view before focus, no assertion/deadline or source weakening. Exact final test on unchanged main **RED 0/1 7.41s**, dimensions below, final assertion for 20×20 fails. Same exact test on one-rule candidate **GREEN 1/1 6.44s**, 0 fail/cancel/skip, original new test 120s deadline (not a performance acceptance).

| Viewport CSS px | Baseline native checkbox width×height | Candidate | Label target (both, minimum) |
|---:|---:|---:|---:|
| 320 | 6.64×20 | 20×20 | 238×86.75 |
| 360 | 7.80×20 | 20×20 | 278×86.75 |
| 390 | 8.67×20 | 20×20 | 308×86.75 |
| 768 | 18.80×20 | 20×20 | 658.88×44 |
| 1440 | 11.95×20 | 20×20 | 421.98×44 |

On both final exact runs, each width native Space toggle and associated label click toggles actual checkbox, visible in-viewport focus outline, no document/card horizontal overflow; no booking history writes, page errors or outbound calls. Optional native tight label screenshots captured for all five widths; inspected actual before/after at 320 (compressed glyph to full square, orange focus intact) and candidate1440 long wrapping label. No generic checkbox/style edits. Current Worker and manager API/schema/lock source unaffected.

Independent exact scoped source/receipt review requested, no runtime repeat or full runner. This is narrow geometry/accessibility evidence, not complete role, AT, browser text zoom, physical/hosted or release acceptance. Rollback this one CSS line and unique test/evidence only; preserve #187 and #158 separate.
