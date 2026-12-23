# Photo Studio gallery
Import real local JPEG/PNG/WebP files or a folder into per-ceremony contact sheets. The participant modes are explicitly local role previews, not an authentication service. Keep the original files; local proofs are resized and re-encoded. Local state persists only in this browser and project; role labels do not imply that a client received a message.

The photographer can set an optional exact album selection target. Family suggestions and couple picks stay separate. Compare two proofs, inspect/zoom, attach a short retouching note, and approve an immutable list. The couple sees each selected proof with its saved note before confirming. If another tab changes a note during review, reopen the confirmation to review those changes before approving. Each version exports the original basename, folder-relative path when available, source SHA-256 when available, ceremony and stable proof ID; subsequent working changes do not rewrite previous exports. Use the separate server-backed `/desk/` and `/review/` for private recipient proofing.

Styles: `gallery.css`. Entrypoint: `mountGallery(container,ctx)` in `index.mjs`. No external images or dependencies are fetched by this module. Seeded illustrations, when supplied, come from `ctx.listPhotos()`.

Verified:
- `node --test gallery/model.test.mjs` — 7 passed.
- `CHROMIUM_PATH=/path/to/chromium python gallery/browser_test.py` — passed at 320, 393 and 1280 CSS pixels. Synthetic JPEG import → IndexedDB reload → independent family/couple choices → duplicate-filename approval with source digest → v2 approval → v1 CSV unchanged. Compare/zoom/Escape and no horizontal overflow also checked. Python dependencies: Playwright and Pillow.
- `CHROMIUM=/path/to/chromium node --test gallery/approval-notes.browser.cjs` — confirms two-tab stale-note rejection, frozen JSON bytes after a later revision, and long-note layout at 320, 360, 390, 768 and 1440 CSS pixels; fictional images and local storage only.
- Related production-path local emulator tests: see `review/README.md`. No physical phone, production deployment or real client data was used.
