# Recipient proof room acceptance
The server-backed, same-origin recipient screen is served by `service/recipient.mjs` at `/review/`. It is deliberately separate from the local Gallery role previews and from the public invitation catalogue. Do not add credentials or private proofs to a static preview site.

`worker-browser.cjs` starts a disposable Workerd/Miniflare Worker with local D1 and local R2, a test-only verified identity binding, and independently isolated family/couple browser contexts. It uploads synthetic RGB images with identical filenames and checks the exact files accepted by the photographer's server. No cloud, client contacts, real purchases or credentials are used.

Install service dependencies with `npm ci --prefix service`, make the Node Playwright package available, install Chromium locally, and run `CHROME_BINARY=/path/to/chromium node review/worker-browser.cjs` at the project root. This does not verify prod infrastructure or deliver any client invitations.

Verified on 2026-12-20 with Chromium 143.0.7499.0, ephemeral Workerd D1/R2 and no production data:
- Staff creates client, project and gallery through the actual `/desk/` page, uploads two different PNG originals with the same filename, and issues a private couple pass.
- The couple opens `/review/` in an independent browser context and approves one photo. The photographer refreshes, downloads JSON, and the approved record matches the original bytes' SHA-256, not just the filename.
- Separate family/two-couple scenario: family B suggestion is visible without electing file B. One couple approves A; a conflicting couple's locked page displays A. The token-bearing fragment is stripped, manual pass entry works, and no test bearer persists in Web Storage or appears in HTTP request URLs.
- These paths passed on Chromium browser contexts sized 320, 390, 393 and 1100px. Physical devices, Safari, live identity provider, a real studio purchase and hosted infrastructure were not tested.
