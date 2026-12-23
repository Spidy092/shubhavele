# Worktable Album · Preserve unsaved text on the same frozen proof

**Scope:** Browser-local Photo Studio only. Narrow evidence for the Album flow in DEV-13 and the revision-bound feedback portion of REQ-098. This is not formal acceptance of either ticket. It introduces no storage, server role, feedback visibility policy, or client delivery channel.

On base [cfce6e0](https://github.com/Spidy092/shubhavele/commit/cfce6e09831c4fbe3a2f76d0fedaf1932069e81c), Album source blob `b2ad81eb74cf8dd9a74841e231a52112de1ee134`, the real Gallery-to-Album fixture reproduced lost unsubmitted review text at 320px and 390px. Next, Previous, changing revision, switching to Layout desk, and exporting a PDF cleared the form. The existing Jump menu's cancel path already worked when a comment was typed. Reviewer name alone was not protected. The underlying archives did not change.

## Corrected behavior

- Next, Previous, Jump, changing proof version, and opening Layout desk ask before discarding unsaved text or a reviewer name. Cancel keeps the same proof, spread, and inputs. A cancelled dropdown change restores its old value.
- Redrawing the same proof and spread after exporting PDF or offline HTML (or reloading that proof in the panel) keeps both inputs. The unsubmitted inputs are not included in the offline client file. Confirming navigation clears the unsaved text and does not create a review.
- A deliberate save clears the submitted text and writes only to its exact proof revision and spread. Keyboard paging retains focus, or sends focus to Jump to spread when the old pager control is disabled.
- Text stays in the open review panel until saved or explicitly discarded within this flow. Browser refresh, close, leaving the Album via Worktable navigation, and cross-device recovery are outside this change.

## Rehearsal

Run with Node 24 and local Chromium:

```sh
node --test studio-source/album/model.test.mjs studio-source/gallery/model.test.mjs
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/album/unsaved-proof-review.browser.cjs \
  studio-source/album/worktable-journey.browser.cjs
git diff --check
```

The focused browser test starts from the actual Worktable, imports a synthetic PNG, locally approves its Gallery selection, and freezes two real two-spread revisions before acting on the review UI. It verifies exact scope, copy retention/exclusion, unchanged archive during export/discard, and explicit review save at 320px and 390px with no external requests or uncaught errors. Existing Worktable coverage separately verifies offline versioned reviews, retries after a failed write/restart, and immutable previous PDF output.

This does not test hosted recipient identity, permissions or private/internal feedback routing, mobile Safari, or a real event running alongside album review. D10/D13 and hosted acceptance remain open. Roll back by reverting the Studio-only UI and its regression; no migration or saved-record conversion is involved.

Integration review reran the exact patch with native Chromium: 13/13 Album and Gallery model tests and 5/5 browser cases (new review-text regression, original five-stage Worktable journey, separate projects with identical filenames, stale archive at 320px and 390px). An earlier constrained parallel run timed out before the third tab opened Proofs; the unchanged baseline also hit that setup stop in a diagnostic. No product defect or cause was inferred from those timeouts.
