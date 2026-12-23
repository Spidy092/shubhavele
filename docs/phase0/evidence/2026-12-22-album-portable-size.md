# Album portable review: prevent returning JSON too large for Studio

DEV-14 browser-local portability; Album/portable response files verified through review commit `e667de2dcacef03cabf3ca30daf560778bb467fe` (no changes to these files from `f48645d`).

Before: in Chromium at 320px, a 90-spread portable review with valid 1,000-character Kannada notes said “Review saved.” The actual downloaded JSON exceeded 256 KiB, and the invoked desktop Studio importer rejected the file.

The self-contained form now measures the UTF-8 bytes it would download, using the same existing 256 KiB limit as the Studio picker. It explains how to shorten notes and leaves all text on the page without emitting an unusable file. The limit is not raised. After shortening only ten notes, the file returned all 90 decisions and Studio imported it, with the remaining Kannada notes intact. No new cross-device syncing, reviewer identity checks, persistence on the guest device, or access rights are implied.

Verification: `node --test studio-source/album/model.test.mjs` 5/5; `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs` 4/4, including the two-context offline 90-spread case; existing `pdf-revision.browser.cjs` and separate full worktable journey passed. Synthetic images and text only; no external network, hosted route, deployment, or print-lab claim.
