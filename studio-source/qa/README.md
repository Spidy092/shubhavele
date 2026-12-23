# Independent Photo Studio acceptance

Run from the assembled Photo Studio folder. No build step, production requests, test accounts or real photos. All storage is in a new ephemeral browser context.

```sh
CHROME_BINARY=/path/to/chromium QA_OUTPUT=/tmp/photo-studio-evidence node qa/run.cjs
```

Runtime: Node.js with `playwright` resolvable, a compatible Chromium executable (or Playwright’s installed Chromium if `CHROME_BINARY` is unset), Poppler `pdfinfo`/`pdfimages`, and `tesseract` with English data. `STUDIO_ROOT` may point at a staged build; it must contain the web/, gallery/, album/, and invites/ trees. Use a fresh output folder for each run. The command serves the selected source via an ephemeral loopback port and closes the server and browser on completion. Files created under `QA_OUTPUT` contain only auto-generated patterns and fictional text.

`receipt.json` records actual pass/fail checkpoints; exit 0 is required. Generated artifacts include the actual immutable CSV, two-spread PDF proof, stationery PNG/PDF and guest HTML, as well as screenshots. SHA-256 hashes in the receipt identify the downloaded bytes for that run. Randomized proof IDs and revision timestamps make new runs intentionally differ. Match file fingerprints, not a golden hash, across runs. `SCENARIO.md` defines the workflow separately from the implementation. Run the program rather than treating the scenario as evidence.

Local role switching is not authentication; project separation in this profile is not evidence of server-enforced tenant isolation. This suite does not certify a lab print master, physical device, cross-device sharing, or a live service. Site sharing/privacy are a separate check.

Run the supplementary second-profile and true desktop keyboard check against those same assets:
```sh
CHROME_BINARY=/path/to/chromium STUDIO_ROOT=/path/to/staged/dist QA_OUTPUT=/tmp/photo-studio-evidence node qa/browser-boundary.cjs
```
The supplementary check confirms that a separate browser does **not** receive the local reviewer's picks. This is a boundary, not a simulated cross-device pass.
