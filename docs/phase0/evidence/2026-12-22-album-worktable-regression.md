# Photo Studio: full local album worktable regression

The [runnable worktable test](../../../studio-source/album/worktable-journey.browser.cjs) covers a single local path across Gallery and Album, separate from the narrower PDF-switch and Worker tests. The protected hosted flow and Phase 5 acceptance are not implied.

Verified actual Gallery, Album and worktable sources at review revision `582ac4515800a70b8a5668e591b1a93c91e6c0da`. The 16 path blobs were previously pinned and matched individually; none changed in the five review files between that verification and this revision. `CHROMIUM=/tmp/chromium node --test studio-source/album/worktable-journey.browser.cjs`: 1 test passed, four end-to-end stages, zero external requests and uncaught browser errors.

- Uploaded three generated PNGs using the real Gallery. Combined family suggestions and couple picks without changing the couple's choice. Only the chosen two original hashes appeared in the CSV or album choices.
- Froze two spreads and downloaded an A4 viewing PDF (841.89 × 595.28 pt, two pages) and matching portable HTML. At 320px in a separate offline browser the four exact embedded photo colours matched, and internal filenames were absent.
- A forced local quota error left the review at 0/2. After closing and reopening Chromium with the same isolated profile, the exact response could be retried; replay was rejected. After a second restart, crop and both separate decisions remained. Re-exported PDF bytes matched the original (SHA-256 `c81b7e71cc7eaa767f019071a332da329cdf2e10669f24b73b35e53942a538bf` for this run; the test compares fresh outputs and does not pin that digest).

Synthetic files and browser profiles only. Browser-local accountability, not identity-verified approval or revocable delivery. Hosted identity/rights/storage, physical devices and print-lab output remain unverified. This check is run independently of the Phase 8 runner.
