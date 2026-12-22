# Shubhavele photographer's desk

Serve the **parent** `photo-studio-build` folder over local HTTP or private HTTPS (for example, run `python3 -m http.server 8000 --bind 127.0.0.1` from that folder), then visit `/web/`. This modular development build cannot be opened straight from a file URL.

This is a single-browser preview, not a multi-user service. Projects, client records, contact details, and settings stay in localStorage; compressed proof copies and reviewed album assets use IndexedDB. Clearing browser site data erases them. Use fictional records during evaluation. The six bundled synthetic images were drawn locally for this release; their source generator is under `art-source/`. There is no signup, paid-account validation, cloud backup, outbound customer message, or live client link in the browser workspace.

**Try it:** Open the sample project. In Gallery, compare proofs, switch the local role preview and approve picks. Open Album to see approved photos, or Invitations to create a project-branded card. From Overview use **Edit project** to set the stage or use one of your own proofs as its cover. **Clients → New client** creates a reusable contact; **Projects → New project** starts an isolated project. Deleting a project removes its proofs, approved IDs, card details and album media, not its linked client. Linked clients cannot be deleted silently.

**Shell verification:** `CHROMIUM_PATH=/path/to/chrome node qa/workspace.cjs` from the build root with Playwright available. It self-hosts a temporary server and exercises the real modules and CRUD. Desktop/mobile reference screenshots are in `qa/screens/`.
