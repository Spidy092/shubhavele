# Local Photo Studio: recover a missing album proof without altering approvals

DEV-13 / DEV-14, review source checked through `84ba5600effc5e7d0443e53c21f086bf1994b618`. In Chromium, removing one frozen album image while keeping the project photos and archive metadata disabled the old PDF/HTML and review buttons. But trying to freeze the unchanged working layout showed “This layout already has a proof” and sent the photographer back to the disabled revision.

The archive now points to the working copy. If the old proof's own stored images are confirmed missing, the unchanged layout can be frozen as a **new** revision when all current frames still have source photos. The old proof stays unavailable and its local decisions stay in its history. The new proof starts with no approvals. A storage read error does not justify replacing a proof, and healthy unchanged layouts still cannot create duplicates.

Tested with synthetic images and local Chromium only:
- `node --test studio-source/album/model.test.mjs`: 5 passed.
- `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs`: 3 passed; one new case reproduced the old block and now checks the recovery action, retained old approval, fresh new export and continued healthy-duplicate protection.
- `CHROMIUM=/tmp/chromium node studio-source/album/browser.test.cjs`, `CHROMIUM=/tmp/chromium node studio-source/album/pdf-revision.browser.cjs`, and the separately packaged `CHROMIUM=/tmp/chromium node --test studio-source/album/worktable-journey.browser.cjs`: passed existing browser/export and end-to-end restart checks.

Does not recover lost pixels or restore/revoke downloaded files, certify print, establish verified reviewer identity, or change hosted rights, storage, or approval policy. No external requests, real client media or deployment.
