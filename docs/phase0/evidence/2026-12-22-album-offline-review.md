# Local album: exact offline review and durable approval

DEV-13/DEV-14 narrow browser fix, based on reviewed GitHub commit `53b348867c38df04427ca0f64f38c8b576fc5d7f`.

Before: forcing a local browser storage error while importing an offline approval left the open archive showing the previous proof as approved, despite no saved decisions. Separately, changing revisions while a portable HTML file was encoding dropped one of the two selected revision photos.

After: local decisions and replay IDs are staged and only shown as saved when storage succeeds. Choosing the same response file retries the same import; a successful response still cannot be applied twice. Portable export keeps the selected revision's complete frozen images even if the studio opens another revision. The file distinguishes source photo selection from album approval and identifies itself as a review request, not an approval record.

Verification (Node 24, Playwright and local Chromium; synthetic photos only):
- `node --test studio-source/album/model.test.mjs`: **5 passed**.
- `CHROMIUM=/tmp/chromium node --test studio-source/album/offline-review.browser.cjs`: **2 passed**; baseline reproduced both failures. Covers local-save rejection, exact retry, duplicate-import protection, source and review labels, isolated offline file at 320px, and reopening after save.
- `CHROMIUM=/tmp/chromium node studio-source/album/browser.test.cjs`: **passed** responsive 320/393/1280 viewports, editor and archive, downloaded two-page PDF and mobile HTML/JSON round-trip.
- `CHROMIUM=/tmp/chromium node studio-source/album/pdf-revision.browser.cjs`: **passed** preserving both A4 PDF pages during a revision switch; no external requests.

Browser-local only. No verified reviewer identity, hosted album persistence, original-asset delivery, customer photos, active migration, deploy, physical phone or print-lab testing. The operation-specific access, retention and approval decisions remain open (D10/D13). No full website build was run in this isolated copy.
