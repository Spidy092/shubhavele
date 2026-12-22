# Album atelier

A browser album designer for the studio worktable. In **Album**, choose separate left/right pages or a single continuous spread, pick among six layouts, assign photos by their project ID, and adjust crop focus. Change the page proportion, title, order or caption, duplicate spreads or start another one. On projects with a frozen gallery selection only approved photos are offered; when there is no approval, available photos are explicitly marked as unapproved. Uploaded images stay local to the project workspace.

**Make proof** validates every visible frame, freezes only the included photos and captures independent JPEG previews (longest side at most 1,400 pixels) in this browser’s IndexedDB. The browser keeps the editable working copy separately. Opening a revision never substitutes the latest gallery bytes for the frozen ones. Missing stored images disable approval and export. Reviewers can mark each individual spread approved, request changes, or add notes; revising and freezing again starts a new proof with no carried-forward approvals. There is no automatic remote publication.

**Client review:** Download the self-contained HTML review file and transfer it using an appropriate private channel. It includes the visible spreads and their photo previews, not hidden photos, original-resolution masters, project contacts or earlier comments. The client opens it in a browser, gives each spread a decision, and downloads a JSON response. Import that response with the exact revision open. Wrong revisions, missing/duplicate pages or an already imported response are rejected. A response is a file, not proof of reviewer identity or server-authenticated approval. Keep the file private; the recipient can save and forward its contents.

**Download PDF proof** creates one raster page per spread on A4 landscape. It is a viewing/approval proof with margins, not a press-ready album: there is no printer-specific bleed, ICC colour profile, lab-specific trim, physical-size guarantee or commercial printer certification. There is no automatic print ordering. A physical sample and a lab profile are required before selling press-ready files.

Public product benchmarks informing this original workflow: [SmartAlbums](https://help.smartalbums.com/article/1208-what-will-my-client-see-in-smartalbums-proofing) for album layouts and mobile spread proofing; [Fundy Designer](https://support.fundydesigner.com/hc/en-us/articles/56957926278171-Export-Albums-Slideshows-Reels) for the distinction between design previews and lab output. No competitor code or artwork is included.

## Tests

From the build directory:

- `node --test album/model.test.mjs`: independent layouts, hidden frame exclusion, stable photo IDs, version isolation, review validation and duplicate return protection.
- `CHROMIUM=/path/to/chromium node album/browser.test.cjs /tmp/photo-album-qa`: isolated Playwright browser; fixture images, no network service. Exercises 320 / 393 / 1280 px, mismatched template layouts, exact versions, immutable image snapshots, downloaded two-page PDF, portable HTML on a 360 px viewport, returned decisions and review rejection.
- `pdfinfo /tmp/photo-album-qa/proof.pdf`; `pdftoppm -scale-to 700 -png /tmp/photo-album-qa/proof.pdf /tmp/photo-album-qa/spread` for independent page-count, page-size and visual inspection.

From the repository root, `CHROMIUM=/path/to/chromium node --test studio-source/album/worktable-journey.browser.cjs` uses the full local worktable: upload synthetic PNGs, keep family suggestions out of couple-approved CSV and album choices, freeze two spreads, and download the same proof as PDF and portable HTML. A separate offline browser returns mixed decisions. A simulated quota error leaves the proof untouched; retry, replay rejection, two real Chromium restarts and byte-identical PDF re-export are checked. The test needs Playwright and Chromium, starts its own loopback server, and blocks external requests. Profile and downloads are temporary unless `ALBUM_QA_OUT` is set to retain the synthetic downloads.

Physical mobile browsers, sustained storage pressure, concurrent multi-device editing, hosted review, print lab handoff and production access control are not established by these tests.
