# Real Album atelier — truthful initial approved-photo loading and recovery

24 December 2026 UTC. Source-only correction to existing album/index.js and album/style.css, independently confirmed exact baseline index blob 910dc7d305fb0f37ef8f646ce40b5b1229b4bc04. This is the same component mounted by protected normal Studio Album editor and local creative Worktable. No backend, schema, payment, identity, new source, export permission, receipt, layout, proof revision or production resource changes. UX-01 loading, error, recovery and accessibility; no claim of full album product/print/camera/AI completion.

## Reproduced defect and real fix

In an actual owner browser reopening a saved hosted album, its exact saved layout had already been committed, but the remounted component initialized an empty photo Map and drew the working copy before asynchronous approved source verification. An assigned frame displayed **Unavailable**, a blank photo selector and active Make proof button even though the saved frame had an approved asset ID. Later verification could restore it; this is a truthful loading-state defect rather than observed persistent data loss.

Native Chromium red test deliberately deferred the source response using the actual untouched mountAlbum. The first assertion failed as intended (one photo selector visible rather than zero). A synthetic saved frame's actual baseline screenshot shows unavailable frame and blank picker. The corrected component does not render/edit/freeze/export the working layout until the first successful current-source result. Existing exact saved state stays in memory and persistence; never writes or clears it merely to load/retry. Loading card has explicit status/busy semantics, failure an alert and visible keyboard-accessible Retry project photos; on successful retry focus moves to restored heading. Stale responses remain fenced by existing fetch sequence; repeated failure offers retry again; no invented source/empty state. Existing authorization and hosted verify, save, undo/redo, media, export, proof archive and permission code otherwise unchanged; subsequent existing source refresh behavior preserved.

Visual grammar uses actual established Album atelier typography, paper, deep green action controls, existing design tokens; no new generic dashboard or artificial progress percentage. Applies DESIGN.md, project design skill and UX-01 state/geometry evidence. Root normal private Studio design research and first-party existing proof/selection flows remain the benchmark; no proprietary assets copied or blanket competitor claim.

## Executed evidence

- Focused actual module Chromium RED 1 failing intended early picker assertion against unchanged source; GREEN 1/1 in 2.61s with actual deferred source failures/retry and synthetic approved image. Before verification no layout controls or Make proof, no save calls. Actual exact saved source ID after retry, actual preview decoded, zero writes and unchanged persisted fixture, successful keyboard retry and heading focus. At 320/360/390/768/1440, actual document no overflow and retry control >=44 CSS px within width. No external network or real records.
- Independent source review and browser focused test 1/1 (3.80s), supplemental stale prior response during newer sync, repeated failed keyboard retry restores focus, latest success exact saved frame and no writes 1/1 (1.79s). Exact independently reviewed source album index e6c90290, style 9088a260, test 77e9f5c5.
- Actual protected normal owner secure Better Auth password cross-Worker browser gallery import/private selection/album edit, second-account session remount reads exact persisted selected frame, frozen PDF proof: 1/1 (16.95s) on merged PR70+73 runtime inputs, actual root pinned Miniflare 5.20261210.0, isolated D1/R2.
- Existing exact local draft/offline review browser 6/6 (12.32s): storage failure/retry, frozen proof switch during encoding, missing archived image, large multilingual response, native keyboard crop focus, failed archive save vs confirmed save. Existing exact PDF revision browser two checks PASS: frozen revision retained across raster pages, 320px unstyled PDF refused and styled reload yields expected two pages. Actual synthetic data, no production/customer or provider access.

Five actual lossless WebP screenshots in album-source-loading/ represent red baseline pending, actual normal loading, 320/1440 error, exact restored saved frame 390. All fictional and local; no screenshot presented as actual hosted deployment. Physical device screen reader, actual owner hosted acceptance, commercial sharing, payment, AI and camera remain separate. Independently reviewed exact PR and CI required before deploy.

Reproduce:

    STUDIO_CHROMIUM_PATH=/path/to/chromium STUDIO_ALBUM_LOADING_CAPTURES=/tmp/album-source-captures node --test tests/studio-album-source-loading.browser.mjs
    STUDIO_CHROMIUM_PATH=/path/to/chromium node --test --test-name-pattern='true owner evaluation: real native password session' tests/studio-owner-evaluation-real.browser.mjs
    CHROMIUM=/path/to/chromium STUDIO_OFFLINE_HTML=memory node --test studio-source/album/offline-review.browser.cjs
    CHROMIUM=/path/to/chromium node studio-source/album/pdf-revision.browser.cjs /tmp/album-pdf-regression
