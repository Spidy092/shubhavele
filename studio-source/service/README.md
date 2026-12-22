# Shubhavele Photo Studio | private proofing service

A separate photographer product, not the customer invitation builder. Its working web entry points are /desk/ (photographers) and /review/ (family and couple). This extends the previously saved isolated Foundation, whose initial brief is retained in FOUNDATION-README.md. No production deployment identity, real customer material, public signup or payment credentials are included.

## Photographers and couples
- Default Worker trusts the internal IDENTITY service binding, not identities or roles sent by browsers. It reads the Better Auth /api/auth/get-session response, requires a verified user, matching session owner and future expiry. D1 lists the team's operator subjects. Missing identity or binding denies account access.
- Only a verified operator can provision, and only against a separate verified purchase and owner record. One reference cannot activate a second studio. HTTP routes cannot create verified purchases or promote operators. Populate the ledger only from the approved fulfilment process. No payment provider is called.
- Photographer desk: client → project → gallery; JPEG/PNG selection; local resizing; private R2 upload; retry interrupted imports by reselecting identical source bytes. The stable asset ID contains the original SHA-256 fingerprint so duplicate filenames remain distinct. Optional ceremony labels. Original files and folder paths are not uploaded. Following couple approval, the studio can download a JSON manifest of exact file names, IDs, original fingerprints when available, gallery, version and approval time.
- Recipient screen accepts either a manual pass or private URL fragment; fragment removed immediately and raw pass kept in page memory only. A reload requires reopening the link or entering the pass; picks persist in D1. Links authorize anyone holding them; they do not verify the actual person's identity. No third-party analytics or automatic message sending.
- Family members suggest. Couples see aggregate family suggestions and make their own picks. Only one couple grant can finalize each revision. Old tabs cannot overwrite later changes. Missing previews block final approval. Staff confirmations and couple finals are separate. Approvals on earlier gallery revisions remain available to staff using the explicit version route.
- Staff can revoke passes; they expire or close when a gallery revision changes. Revocation stops future server reads, not offline copies or screenshots. Only the token digest is stored in D1.
- Private media: server accepts noninterlaced RGB/RGBA PNG previews, validates magic bytes, CRCs, dimensions and decompressed scanline shapes, then strips ancillary metadata and normalizes compression. Maximum 4 MiB input, 2048 pixels each side, 2.5M pixels total. Browser resizes originals to a 1,200px maximum side; 25 images per batch; 30 MiB/50 MP per original. No public bucket, no photo-original hosting. Image pixels themselves may still contain sensitive content.

## Run
    cd service
    npm ci --ignore-scripts --no-audit --no-fund
    npm test
    CHROME_BINARY=/path/to/chromium node tests/staff-browser.cjs
    CHROME_BINARY=/path/to/chromium node ../review/worker-browser.cjs

Browser checks need Playwright and the sibling qa/lib.cjs helper. Synthetic tests use ephemeral local Workerd, native D1 and R2. The injected Better Auth service response tests the adapter contract, not a real login. The broader album/invitation/operations tools in this release are a local preview, not hosted by this proofing Worker.

## Before real client use
1. Dedicated D1 and private R2; apply both migrations **in order before starting the updated Worker**. Bind DB (D1), PROOFS (R2), IDENTITY (trusted authentication Worker service binding) and AUTH_ORIGIN (exact HTTPS origin, no trailing slash). Route /api/*, /review/*, /desk/* on the dedicated photographer origin, not the customer database or application.
2. Connect real verified users and a working same-origin login redirect. The desk currently assumes that the photographer already has a valid session. Establish operator subjects via a separately verified admin process; connect auditable offline/provider payment fulfilment for photo_verified_purchases. Entering a reference alone is not payment verification.
3. Approve storage budgets, quotas/rate limits, backups/restore, retention, global suspension, credential rotation, orphan cleanup and consent/deletion procedures. D1 and R2 do not share a transaction; a crash can leave an unreachable object. Pilot bounds are not contractual hosting terms.
4. Test real devices, sustained volume and production monitoring, then run first-studio acceptance. Real email, payment, original delivery, photo lab fulfilment, durable invitations/albums, production deployment and live studio acceptance are not claimed.

## HTTP contract
- GET /api/session; POST /api/team/studios; POST /api/team/studios/:id/members; DELETE /api/team/studios/:id/members/:subject. Client/project/gallery collections below /api/studios/:id.
- Gallery /api/studios/:sid/galleries/:gid supports POST /revisions {expectedVersion,items:[{assetId,fileName,ceremony?}]}; GET /revisions and /revisions/:version; PUT /proofs/:assetId (private PNG); GET /proofs/:assetId; GET or POST /grants {role,version,expiresInHours}; DELETE /grants/:id; GET /couple-approval or /couple-approval/:version.
- Recipient requests send Authorization: Bearer <pass> to GET /api/review, GET /api/review/proofs/:assetId, PUT /api/review/picks {expectedEdition,selectedAssetIds}, POST /api/review/approve {expectedEdition}. Never place the pass in a search parameter. A retry of the winning approval at the same edition is safe.
