# Shubhavele Photo Studio — review build

This package contains two **separate** surfaces:

- **Browser workspace** (`web/`, `gallery/`, `album/`, `invites/`): working demo for projects, client records, proof selection, album layout and stationery exports. It is the version used for the private hosted review. Photos and drafts stay in browser storage. The Family/Couple controls in that preview are role simulations, not hosted client accounts.
- **Private review Worker** (`service/`): staff provisioning after recorded purchase, private PNG proofs, scoped family/couple review passes, exact selections, and an approved manifest. This is locally tested on Workerd with D1 and R2 and synthetic identity. It is not connected to the private preview or any production account.

## Run the workspace
From this directory, start `python3 -m http.server 8173 --bind 127.0.0.1`. Open `http://127.0.0.1:8173/web/`. Do not use a shared listener for the source directory. Try the fictional wedding first. Use exports or backups for anything you need to retain; clearing site data can erase local projects.

## Run the service checks
From `service/`, run `npm ci` and `npm test`. The private reviewer browser test is documented in `review/README.md`. Apply both SQL migrations before starting a hosted Worker against an approved isolated database. Do not configure production bindings from this package without the identity/storage and operator review in `service/README.md`.

## Product acceptance remaining
Connect the hosted workspace and review service to approved identity and storage, verify staff create studio accounts only after confirmed purchases, and test isolated client access and deletion/retention end to end. Keep payment activation, customer invitation hosting, and automated print-lab dispatch outside the pilot. PDF exports are proofs or printable stationery, not lab-certified album masters.
