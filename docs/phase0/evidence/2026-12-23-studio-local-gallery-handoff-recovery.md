# Local Gallery approval and Album handoff recovery

**Scope:** The browser-local Worktable delivery slice of DEV-12. It does not verify designated-client identity, grant hosted roles, authorize storage/release, or complete DEV-12 or REQ-099.

## Reproduction and correction

On review commit [426b4e6](https://github.com/Spidy092/shubhavele/commit/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582), Gallery entry blob `733a2d0c922d80f4672f86728eee69d892632fa4`, an IndexedDB quota error after saving a new local approval left the Gallery v2 export valid while Album still consumed Gallery v1. Both 320px and 390px browser runs reproduced that difference. Gallery initially showed a generic error, then showed only “Approved v2” after reload without reporting what Album had received.

Gallery now reports the saved local decision separately from the actual Album source read from IndexedDB. If a handoff did not complete, the same local Couple review and confirmation retries the saved version. If the decision write itself failed, the error says no new approval was saved. This is a readback and recovery UI change; it does not combine the existing stores into one transaction, modify the retry rules, alter any frozen rows, or issue a client notification. Reopen/reload Gallery to recheck the browser's Album source; this is not a live cross-tab or cross-device signal.

## Tests

```sh
node --test studio-source/album/model.test.mjs studio-source/gallery/model.test.mjs
CHROMIUM=/path/to/chromium node --test --test-concurrency=1 \
  studio-source/gallery/album-handoff-recovery.browser.cjs \
  studio-source/album/worktable-journey.browser.cjs
git diff --check
```

The focused test uses two real synthetic PNG imports and the displayed Studio Gallery/Album controls. At both widths, it confirms Album still uses v1 while v2's exact metadata is saved, the interruption remains visible after reload, and confirming the same selection delivers v2 without creating v3 or changing either JSON export's bytes. It freezes an Album proof against v2, reopens original v1, then verifies separately that rejecting the v3 history write advances neither Gallery nor Album. No network destinations other than local fixtures, real media, or real participants were involved.

Rollback: revert the Gallery-only UI and its test/evidence. It adds no storage keys, new record format, migrations or deployment settings. Hosted consented clients, device coverage beyond synthetic Chromium, and independently authorized release/approval remain separate.
