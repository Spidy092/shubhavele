# REQ-092 · ordinary Directory bounded read recovery

26 December 2026 IST. [Exact scope reservation #8087097438](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8087097438). Current main at reproduction a5cb42d7939d1546a5637c5348306ce8dafc0ddd, actual merged #265 Directory8afa9ed7d4775151f84ba3b555e503693dd29ef0 and Desk34da2e8100fa6be5df8da225af2873e9c1f3080d. Latest recheck 497997cb0846fabca277bf31bf2b8ea2029b123f still identical two preimages. Fresh 59 active PR filename sets at start, only intentional #280 Directory parent. This local child uses the exact later frozen H known-receipt Directory6c7bacf5424953ee36796a1ee74b2f56abca2dbf as baseline; the existing request helper is identical to main and all prior row focus, pagination, engineering-local request and known historical receipt hunks remain unchanged. Do not publish until #280/G/H serial dependencies integrated and fresh controller scope/dependency checks.

## Actual causal defect and correction

Ordinary actual Directory at 390 CSS px with intercepted fictional GET responses: session GET held 12.006 s and selected record detail GET held 12.998 s, both left Refresh access disabled, entire Directory inert and initial status Checking…; release of each exact response recovered normally, no unexpected requests/page errors. This shows blocked recovery for an observed >12 s interval, not proof of an infinite live outage. Existing read helper has no deadline for fetch or JSON body.

Only the existing request(path,body) helper now creates AbortController and 10 s deadline for the GET branch, attaches the signal only to reads and awaits response.json() under the same deadline, clears timer on success/failure, and raises concise timeout error (“Directory read timed out. Retry the action or refresh access.”). Existing act finally restores controls by current epoch; no shared act/state/navigation/auth change. Existing verified denial statuses and current scope/dirty handling unchanged. PUT body branch creates no controller/timer, no signal, retains returned JSON promise and existing acknowledgement/readback handling; separate engineering request POST fetch unchanged. No actual or simulated PUT or write tested. Engineering capability/receipt GETs use this same helper; existing local availability/error guards unchanged, source-only interaction review for those dependent routes, not repeated native H/G tests.

## Executed actual ordinary browser verification

Node24.24.0, Playwright1.65.1, Chromium158.0.8127.0. New focused test bfaffff0f29b6a23c5f2460d3b42ae138c17d6d1, exact actual Directory HTML/JS, existing Desk CSS, loopback HTTP server with existing-shaped fictional session/list/detail GET DTOs and real held transport/streamed partial JSON. All non-GET/outside requests blocked; no real session, account, private Worker, permission, role or write. No provider/actual data.

    PLAYWRIGHT_CHROMIUM_EXECUTABLE=<existing local browser> DIRECTORY_READ_RECOVERY_CAPTURE=<scratch> node --test studio-source/service/tests/directory-read-recovery.browser.cjs

Exact frozen H baseline **0/1**, 22.203 s test / 26.422 s process, exit1: 16 s wait for stalled session release/timeout message exceeded. Exact candidate2ec12d689a2aa5d243ede7852c612376ac586e5b **1/1 PASS**, 36.555 s test / 38.195 s process, no failures/skips/cancellations. Actual observed elapsed session10.343 s, detail partial-body10.232 s (headers and incomplete JSON transmitted), More records10.449 s; browser closed each held transport. Recovery controls released and status shown, no automatic retry. User explicit Refresh session obtains fresh valid fictional context; stalled selected detail body after explicit dirty-discard confirmation leaves old selected editor and draft intact, retry opens correct second record; stalled same applied-scope More retains list/cursor/selected row and draft, explicit retry requests exact same q/filter/after then loads 22 records. Existing 401/403/404 still clear private root, sign-in CTA only on401, valid Refresh restores ordinary context. Zero outside or non-GET requests and page errors. Node syntax checks. Initial timeout state verified no horizontal document overflow at 320/360/390/768/1440, actual detail/pager recovery at390 (not five complete timeout cycles). No test of actual PUT/POST, no actual hosted authority, no full runner.

## UX and captures

Project AGENTS/HANDOFF, DESIGN, Shubhavele design skill, UX-01/SaaS, Impeccable Operate manual and Webapp Testing applied; machine launcher unavailable in isolated fixture, hooks off, no detector/axe or full design certification. Actual capture hashes (fictional fixture, not committed images):

| Capture | Git blob |
| --- | --- |
| 320 session timeout | 42d9ccebcd26f64dc6ce05a2f9fe7fab8dd26a55 |
| 360 session timeout | 4dbf29eea01c5ddd0896386286986067c82e27df |
| 390 session timeout | 7179cbd5a6cecb08222538b4cee80ba2eaada885 |
| 768 session timeout | 9647803620e178993cb859031469f503c6e8e0ea |
| 1440 session timeout | 4583cedd84a354850ded500bf80c43edf7a6b849 |
| 390 detail timeout full page | dae9cc78e1d80b6375952d422a87d699686dca0e |

Actual 320/1440 timeout viewport and full-page390 detail timeout manually viewed: existing Refresh/status readable, selected record and unsaved fictional notes remain visible, controls released; brand symbol deliberately404 in fixture, not a hosted logo failure. Existing global live status may be above the fold during pager/record navigation; no shared UX/focus change claimed. No new CSS, dead real actions, actual deployment, real authority or formal REQ acceptance. Independent exact peer and controller serialization/combined integration required.
