# SA15/SA20 static table region navigation · 28 December 2026

Scope: controller reservation [#111, comment 8143294458](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8143294458). Source only, no actual payment, audit, support, settings, security, authorisation or operation. Existing illustrative SA15 and SA20 deliberately contain no live records or executable actions.

## Source finding and bounded correction

Baseline main `527f1b4a04294f22eac55e35cfca1c580679bd66`, static atlas blob `fef5d46143cffbd2b558ffdcb79a92f9b6b5270c`. Refresh to main `6bea1bcb58b9dfacd4acd43e81251e742f124a5e` changed only the three REQ-072 presentation/test/evidence files; exact atlas blob unchanged and 84 initial open PR file lists (all returned) plus refreshed list showed no overlap with the reserved three paths. Current coordination ledger reserves them to this backup lane.

Both SA15 and SA20 had a scrollable `.table` containing the 395px-minimum table, but lacked the explicit named keyboard-region semantics, column scopes and dedicated focus-visible outline used in SA06. Reuse that existing pattern only, adding unique ids to existing headings; role=region, tabindex=0 and aria-labelledby to wrappers; aria-labelledby to tables; scope=col to existing four column headers; separate scoped focus-visible styles. Keep SA06's rule unchanged. No change to table rows, empty state, disabled action text, links, layout sizing or operation boundary.

Candidate atlas blob `d48a76abe75bd767bed10078012b7761d47668a0`, source commit `754511bd6177ef8cd5220ed63c4b36bd9dd46dcd`, test commit `4d5d0c3609b179a720adf84fbd6c277fbbd390bd`. 

## Developer evidence

Disposable exact fixture / Node 24 using source bytes from GitHub connector. 
- Baseline: `node --test tests/dot-sa-table-region-navigation.test.mjs` — 1 pass, 2 expected failures (both named-region openings missing), 1 optional native browser skip. Exit 1.
- Candidate: `node --test tests/dot-sa-table-region-navigation.test.mjs tests/dot-sa06-studio-wireframe-table-accessibility.test.mjs tests/dot-sa-atlas-review-navigation.test.mjs tests/dot-sa-catalogue-policy-display.test.mjs tests/dot-sa-refund-hosting-policy-display.test.mjs tests/dot-sa11-inventory-group-navigation.test.mjs` — 15 pass, 0 fail, 3 optional native browser skips. Exit 0. New focused source assertions 3/3. Source bytes, the adjacent tests and companion concept HTML were staged only in a disposable temporary directory, removed automatically.
- Native local Chromium **not run**: installed launcher `/usr/bin/chromium` points to missing `/usr/lib/chromium/chromium`; actual target directory absent. With authorised temporary-profile execution, Playwright launch returned exit 127. The source inconsistency is confirmed, but do not infer actual keyboard or geometry failure in the baseline, and do not claim fixed browser rendering or assistive-technology success.

Run the new optional test on the working existing runner with `SA_TABLE_REGION_BROWSER=1 LOCAL_CHROMIUM=/path/to/chromium node --test tests/dot-sa-table-region-navigation.test.mjs`. The test uses only exact existing static SA15/SA20 panels plus current CSS, JavaScript off, 320/390 widths, 32px CSS root, no external requests; validates named region/table, four headers, wrapper horizontal overflow and document containment, first Tab focus, 2px outline, ArrowRight scroll and no errors. This is CSS-root scaling, not a physical device or browser-default preference. Independent review/native rerun and project-wide build are pending; no formal acceptance or deployment claim.

Rollback by reverting these three source/test/evidence paths only. Preserve all explicit holds.
