# Phase 8 REQ-062 · Keyboard crop focus in the private Album

Pinned local Album source is unchanged from review `ca02d73f5ee9233b74aa8a9a2a5947ca17d55f8f` through `fa980e73d1ea112c5930a535ea9c0cdf3325357e`. Before: a native Right arrow changed an Album crop slider from 50 to 51, then the crop save replaced the slider and lost keyboard focus. The next arrow could not continue adjusting the photo.

A crop change now updates the main photo, current spread thumbnail and local draft without replacing the range control. Native arrow increments and Tab behavior remain intact; no new shortcut, drag requirement, or focus trap was added. The fix does not modify customer invitations, hosted review, or restore and retention policy.

Verification: `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs` 5/5, including a 320px browser using native repeated arrows (53% horizontal and 48% vertical), matching preview/thumbnail, normal Tab departure, and identical crop after reload. `node --test studio-source/album/model.test.mjs` 5/5; existing PDF race and stylesheet-recovery checks and full worktable browser journey passed. Synthetic media only. This is one accessibility improvement, not full Phase 8, assistive-technology, or physical-device acceptance.
