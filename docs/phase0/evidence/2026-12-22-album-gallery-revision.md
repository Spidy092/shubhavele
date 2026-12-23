# Photo Studio: carry the approved Gallery revision into Album

DEV-12/DEV-13 browser-local product change, against Album and Gallery sources verified through review commit `9c4fbfc869983ad2ab2820625920ee73628b3f20`.

Before, the local Gallery had numbered approval/CSV history, but Album consumed only a live list of photo IDs and could not state which revision drove a proof. The unchanged layout could not be frozen for a new approval. Chromium reproduced the missing Gallery revision label.

After: Gallery saves the selected IDs and the revision/timestamp together in the project browser media record. Album reads that same record and rechecks the selection before creating a proof. A newer approval from another tab refreshes the editor and asks the user to check the photo choices rather than freezing an unobserved version. Gallery version appears in the working copy, each frozen archive revision, and the offline review HTML. An identical layout for Gallery v2 makes a distinct unapproved proof while the Gallery v1 archive and decisions stay unchanged. The existing PDF remains an album viewing proof; this does not add a Gallery stamp to the PDF itself. Modified or missing photos cannot silently retain a named local selection; earlier unversioned proofs are not retroactively labeled. No original-file bytes or photo metadata are newly exposed in the portable file.

Verification: `node --test studio-source/album/model.test.mjs` (5/5); `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs` (3/3); local `browser.test.cjs` and `pdf-revision.browser.cjs` passed; `CHROMIUM=/tmp/chromium node --test studio-source/album/worktable-journey.browser.cjs` (1/1, five stages), including actual synthetic uploads, Gallery v1 and v2 via separate tabs, stale freeze refusal, preserved approvals, offline only, and exact PDF bytes across restart. No browser errors or external requests during the worktable run.

No hosted route, role, migration, real original verification, production policy, or live data change.
