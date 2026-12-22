# Photo Studio stationery: local JPG sharing copies

DEV-11 and the creative requirements explicitly ask for JPG, PNG and PDF. Existing Stationery source at review commit `4250d319e3124a903c47dbfa3d41db4d6c301bf9` (unchanged from pinned `e667de2`) did not offer a JPG action. The Chromium baseline failed on the missing control.

The three private local editions can now download a real 1500 × 2100 RGB JPG of the same card front as PNG, captured from the open draft. The compact hint distinguishes JPG/PNG fronts from PDF and offline HTML. PDF enclosures and the normal required-name/date gate are unchanged. The raster encoder verifies its returned image MIME type before labeling a download, rather than sending PNG bytes under a JPG extension.

`node --check studio-source/invites/index.js` and `node --check studio-source/invites/exports.js` passed. `CHROME_BIN=/tmp/chromium python3 studio-source/invites/qa_invites.py --out <scratch directory>` passed all 10 Chromium checks. Pillow decoded actual JPEGs for Lantern Courtyard, Blue Post, and Jasmine Imprint; image dimensions, RGB, matching synthetic portrait, and existing PNG/PDF/HTML exports were checked. Mobile layout verified at 320px plus 393/768/1440px; no external requests or uncaught browser errors.

This is a local draft-sharing format, not a new stationery approval/release state, a production renderer, or a print-lab proof. Approved stationery revisions, rights, QR and printer validation remain open. No real client data or external services.
