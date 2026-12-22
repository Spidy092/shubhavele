# Local Studio Stationery · Keep the last portrait choice

**Scope:** The browser-local draft-to-export slice of DEV-11 and REQ-077. No hosted approval, print profiles, account rights, or publish behavior is changed or verified.

On review [25d8763](https://github.com/Spidy092/shubhavele/commit/25d876304fda68fd1d0bec1181e8a9d92b546dde), invitation module blob `d208fb0f1658ca6c3a3594314d6d25300e507c89`, a first upload whose decode finished later replaced the newly chosen portrait in the preview, saved draft and actual PNG. This reproduced at 320px after a later upload and at 390px after selecting the same Studio project's locally approved Gallery proof. A pending upload could also reinsert a removed portrait and persist it after reopening.

The editor now tracks the latest explicit portrait choice separately for each mounted edition. A superseded decode can neither update the pictured image nor replace its status. Upload and selecting an approved Gallery photo both advance the choice; Remove explicitly invalidates earlier work. It keeps the same local draft format, edition behavior, approved-photo source, export renderer and file labels. No new storage keys or original-file export are added.

## Rehearsal

```sh
node --check studio-source/invites/index.js
CHROMIUM=/path/to/chromium node --test studio-source/invites/portrait-choice-order.browser.cjs
CHROME_BIN=/path/to/chromium python studio-source/invites/qa_invites.py --out /path/to/workspace/stationery-evidence
git diff --check
```

The regression uses synthetic PNGs through the real Worktable. It delays one native decode to control ordering, compares the downloaded card PNG bytes before and after the old decode finishes, checks the exact displayed and saved portrait, then verifies that Remove remains recorded across a reload. It exercises both ordinary Upload and Gallery-pick paths at mobile widths. No external requests, browser errors, real participant images, or production record access were involved.

This does not certify lab printing, camera devices, the accessibility of physical mobile browsers, or hosted recipient approval. Reverting the local module and its regression needs no migration.
