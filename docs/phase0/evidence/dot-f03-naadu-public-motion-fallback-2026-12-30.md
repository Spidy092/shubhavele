# AT-F03 · Public Naadu original sample local fallback

30 December 2026 IST · exact scope reserved in [#111 comment 8215717999](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8215717999).

This is distinct from the actual published static guest receipt [#671](./dot-at-f03-local-published-static-fallback-2026-12-30.md). Public original Naadu sample only, not an actual customer invitation or guest release. Product code unchanged. The template actually uses guarded 2D decorative petal canvas (`data-na-petals-canvas`), not the shared conditional dynamic wedding-motion import used by other wedding templates.

## Exact local verification
- Product-test draft [#859](https://github.com/Spidy092/shubhavele/pull/859) tested code revision `6e2a771e71a1f3d0b9aab0e74ddee7730b75814c`; test blob `df2449baa3a08ac76cab10f4bc7bee5c277e3d2e`.
- Naadu source blob `aee517d56380a8284e4356be5c6b4856209fb9a1`; shared invitation client `e4a21a57417a4d7d6627d33c35ce7d3478351e86`; guest helper `c6df316cc961464efc0c2fc5698afd331ccb0a91`; lock `7d0ea766868447205925898ca2dcd6b8c37f4f70`.
- [#862 initial verification-only run 52716897596, job 163152696584](https://github.com/Spidy092/shubhavele/actions/runs/52716897596/job/163152696584) failed **before browser test** on fixture regex syntax, not a product defect; corrected escaping only, no change in assertions.
- [#866 exact verifier a38bd333, run 52717139421, job 163153506760](https://github.com/Spidy092/shubhavele/actions/runs/52717139421/job/163153506760) terminal 4/4 PASS, fail 0. Node 24.24.0, locked Chromium, compiled static build, actual original route served from local isolated fixture, no external network. Code check and locked build passed.
- Native command `CUSTOMER_PUBLIC_TRIAL_DIST="$PWD/dist" node --test --test-concurrency=1 tests/naadu-public-optional-motion-fallback.browser.mjs`.

## Actual tested results

| Width | Mode | Result | Optional blocked images |
|---|---|---|---:|
| 320 | scripted, context unavailable | PASS | 11 |
| 320 | JavaScript disabled | PASS | 12 |
| 1440 | scripted, context unavailable | PASS | 11 |
| 1440 | JavaScript disabled | PASS | 14 |

Each run delayed static HTML and one optional artwork request by 350ms; all image requests blocked before retrieval. Actual static date/venue/directions link visible, event contact placeholders explicitly not actionable, no horizontal overflow. In each scripted fresh browser the exact decorative canvas was requested once and returned null; WebGL disabled. Actual pointer opening and keyboard View event details worked, replay and keyboard Skip focused details and retained essential content. Share demo button, with unavailable device share and controlled clipboard failure, showed the exact original fixture demo URL excluding fictional guest query. No actual share or clipboard writes. The attempted automatic audio play was denied by local fixture (one invocation each); zero media requests and all actual media remained paused. No audio rendering or playback. The independent fresh no-JS context retained native anchor and essential details, while unwired share field and opening button were hidden, not falsely enabled. Zero unexpected/outside requests, writes and page errors.

## Acceptance remains open

No actual paid customer contact/share static control currently exists in #671's renderer. The sample's event contact placeholders are deliberately not real contact links; brand contact links were not activated. This does not verify actual map navigation, external sharing, publishing, active WebGL context loss, physical device/network/AT, all-template renderer or rights parity, production/cache availability, or approved numerical performance budgets. The 350ms fixture delay and viewport sizing are lab probes only. No protected source, actual customer data, provider, payment, hosted configuration or live DB changes; no formal execution-register change. Rollback is reverting only this test/evidence pair.
