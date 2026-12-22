# Local Studio Gallery · Return from the proof reader without losing focus

**Scope:** The browser-local proof inspection and comparison controls in DEV-12. This is not hosted recipient, approval, or complete selection-handoff acceptance.

On review [86625b6](https://github.com/Spidy092/shubhavele/commit/86625b6467e1ecf4f6ceb419f7b15f87c41f6a81), Gallery blob `c8edf919c03304694f358d01afac85b527e4def7`, choosing a photo from inside Inspect or Compare replaced the contact sheet and its original opener. After closing, Chromium focused the document body instead of a usable Gallery control. The behavior reproduced at 320px and 390px with ordinary local proof choices.

The reader now resolves its current Gallery opener by proof ID or the Compare action when it closes. If the active filter excluded the new pick, focus moves to the selection filter. A dismissed old reader does not focus another project or interfere with a newly opened dialog. Frozen rows, original media, review authorities and file exports are unchanged.

## Rehearsal

```sh
node --test studio-source/album/model.test.mjs studio-source/gallery/model.test.mjs
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/gallery/proof-reader-focus.browser.cjs \
  studio-source/gallery/album-handoff-recovery.browser.cjs \
  studio-source/album/worktable-journey.browser.cjs
CHROMIUM_PATH=/path/to/chromium python studio-source/gallery/browser_test.py
git diff --check
```

The focused test imports two synthetic images into the actual Worktable. It verifies Escape after picking in Inspect, keyboard/touch Close after the opener is removed by a filter, and Escape after zooming and changing a pick in Compare. It independently confirms pick counts, destination focus, horizontal fit and no external requests or uncaught page errors at 320px and 390px. Touch is Chromium emulation; no physical phones, live users or hosted access were exercised.
