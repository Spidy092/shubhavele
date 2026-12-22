# Local Studio Album · Drag a project photo into a draft frame

**Scope:** The draft layout input in DEV-13. The Worktable already allowed placement by project photo ID via **Photo for frame**. The optional mouse gesture uses that same pool and the same `setFrame` operation. No role, grant, approval, data retention, persisted schema, print eligibility, or hosted behavior changed.

On [92192aa](https://github.com/Spidy092/shubhavele/commit/92192aaca2447bf6aaf31c7cc98ea581e74ec0bf), Album blob `74748440459c9c0effe956e9ad11e1d1bc3281a5`, the real Worktable journey had no pointer source. The new collapsed tray shows names from the same current picker only; when approved photos exist, both surfaces use that approved list. The folder upload and native Photo for frame picker are unchanged, including for touch and keyboard. The gesture copies a reference into a draft frame, rather than moving an original or creating a review.

The browser carries only a generic `text/plain` drag marker, not a filename, photo, URL, or project ID. Drop ignores external text and checks the same mounted draft, frame and freshly read local project pool before the existing save operation. A superseded or unavailable selection leaves the draft untouched and reloads the current choices. No photo data is written to the operating system clipboard.

```sh
node --test studio-source/gallery/model.test.mjs studio-source/album/model.test.mjs
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/album/worktable-journey.browser.cjs \
  studio-source/album/worktable-project-boundary.browser.cjs \
  studio-source/album/portable-static.browser.cjs
CHROMIUM=/path/to/chromium node studio-source/album/pdf-revision.browser.cjs /path/to/local/evidence
git diff --check
```

The existing native journey now includes a real mouse drag at a desktop viewport, external unsupported text, then a normal Gallery v3 change in a second tab removing a previously offered photo. It verifies that the stale drop does not write the draft, and that 320px and 390px keep the native picker. A keyboard selection after recovery saves the intended current photo. Frozen records, an actual old PDF and its portable HTML export are byte-identical before and after draft placement. Only synthetic fixtures were used. Physical touch devices, unsupported browsers, hosted persistence, designated client approval, original master files and lab printing remain unverified.
