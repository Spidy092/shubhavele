# Checkout-to-publication: retry status readback · REQ-053 / REQ-054

**Scope:** Customer dashboard only. The publication worker, database, payment, entitlement, URL allocation, and permission rules are unchanged. Reproduction source: `6956330899128474a272707fada12ef0ac35bbe4`. Final integration base: `1db9bbca17d1650eec148d6b4dfe0fc5710e41e5`, including the separately merged editor Undo and older-draft deep link.

The baseline browser reproduced three faults: a completed retry still reported an error if the POST response was lost; unreadable POST and GET responses left another retry available and labeled the preceding link current; and a later live generation was reported as if it were the requested one. The retry still submits only the existing generation. On an ambiguous response it uses a read-only status request, and only confirms success when that same generation is live. If status remains unavailable, it labels any preceding link last known, withholds another publish or payment, and focuses **Check publishing status**. A later generation is reported as such.

Evidence:
- Compiled Astro shell, Playwright, local Chromium: three baseline regressions red for the expected assertions. Final `node_modules/.bin/astro build` built 42 pages and the served dashboard matched blob `dcf2a2665806bc2764b5291ab8f3afdd576b79ee`.
- Final serial `node_modules/.bin/playwright test -c qa.config.cjs --reporter=line`: 21/21, 0 skipped, including existing payment return and editor Undo regressions. The fixture intercepted only fictional local API traffic. One earlier concurrent attempt was invalidated by Chromium target/page crashes while `/tmp` had only 9.4 MB free; it is not counted as a pass.
- Final serial `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium node --test --test-concurrency=1 tests/owner-editor-deep-links.browser.test.mjs tests/catalogue-owner-browser.test.mjs tests/customer-journey.workerd.mjs tests/publication.test.mjs`: 18/18, 0 skipped. This includes the preserved older-draft route, compiled catalogue-to-synthetic-payment-to-frozen-guest flow, and local Workerd/D1/R2 outage recovery on the originally paid generation.
- Independent reviewer ran the exact final compiled shell and dashboard blob: 4/4 retry browser checks and 1/1 local backend retry check.
- Supplemental `bash scripts/ph0/run.sh` using the existing control-book and studio snapshot in the scoped app overlay: 171 requirements, 129 scenarios and 23 decisions validated; 57+10 tests passed, 0 skipped. This does not represent a complete latest-tree build of the separate studio.
- `node --check public/app/studio.js` and `git diff --check` passed.

No hosted TEST checkout, real credentials or money, physical-phone verification, production changes, policy approval, approval/rights gates or phase acceptance are claimed. An outage still requires a fresh status check; successful local recovery does not prove the live storage or provider setup.
