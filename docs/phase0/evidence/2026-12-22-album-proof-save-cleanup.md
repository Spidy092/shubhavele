# Local Album · clean up a failed proof capture without losing saved revisions

DEV-13 and REQ-058, scoped local maintenance against exact Album source through review `f30ddd4e6543691424dd491b7a873314cdeae8c1`.

Before: a confirmed local storage quota failure while writing the proof index left two extra IndexedDB image blobs in Chromium under an unknown revision ID. The archive still showed only two proofs. Retrying would create a fresh ID, leaving more unreferenced private media in the same browser.

After: an unfinished capture deletes only its exact project/revision/image keys, and only if reading the archive confirms there is no durable entry. A commit followed by an error still preserves the saved images; the UI asks the studio to reopen before retrying when it cannot verify the save. Existing photos and approved archive revisions are unchanged. There is no scan or purge of historical or unrelated data and no change to retention policy.

Checks: baseline reproduced four stored pixels becoming six despite a failed save and unchanged archive. `node --test studio-source/album/model.test.mjs` 5/5; `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs` 6/6 on full rerun, including exact rollback, retry, and committed-but-error reopen. An earlier browser batch showed a Chromium page crash and a crop reload timeout; both isolated reruns and the full six-case rerun passed. Existing portable static, PDF preflight/race, and full five-stage worktable journey all passed. Local synthetic media only; no hosted storage, real record, release permission, broad deletion, or deployment.
