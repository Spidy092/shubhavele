# 02 · Clean development environment

Use a complete checkout, Node 24.24.0 for parity with the local evidence, npm with both committed lockfiles, Python 3.11+ with SQLite JSON support, Git and Bash. Work in disposable local storage. The rehearsal checkout is only the verified subset. Do not copy its repository metadata. The overlay includes a workflow proposal. Review trigger, action versions and permissions before enabling it remotely.

1. Verify the baseline commit and clean status. Review package manifests, resolved endpoints, install scripts and permissions. From repository root run `bash scripts/ph0/run.sh`. This quick lane uses no npm download. Use `--baseline` on a pristine source snapshot only, before updated entry pointers. An installed overlay can be checked using the default lane.
2. In a permitted dependency environment use `npm ci` and `(cd studio-source/service && npm ci)`. Do not update the lockfile to work around an unavailable network. Install compatible Playwright browsers via `npx playwright install chromium firefox webkit`. Install Poppler and English Tesseract for studio QA. Follow studio-source/qa/README.md and invites/README.md for Python browser dependencies.
3. Test only with synthetic mail capture, mocked Cashfree and temporary Miniflare storage. The studio's browser prototype runs from its own root at loopback using `python3 -m http.server 8173 --bind 127.0.0.1`. Never serve the entire repository. For the catalogue use `npm run dev -- --host 127.0.0.1`. The site dev server does not supply an authenticated Worker backend. Use the Workerd tests for integrated paths.
4. Run `bash scripts/ph0/full.sh` after prerequisites. This sequence stops on failure. Record all additional missing evidence independently. Playwright preview requires the Astro build and port 4322. Run the daily scan separately and run station-specific QA per archive instructions. Do not run a live catalogue test against a remote host without authorization.
5. Use separate local state per suite. Reset only disposable test directories after evidence capture. Never reset a shared D1, R2 or provider environment.

| Scope | Binding boundary |
|---|---|
| Main Worker | DB, DRAFTS, PUBLISHED_HTML, PUBLIC_ASSETS and explicit APP_ORIGIN. Committed Wrangler settings are local examples. |
| Auth | Development on loopback with AUTH_LOCAL_DEV and AUTH_EMAIL_MODE capture. Use ephemeral test-only secrets generated within the fixture runner. Missing Google or Resend setup keeps live methods unavailable. |
| Payments | Sandbox only, configured price in paise and mocked provider in tests. Production orders are deliberately blocked. |
| Guest delivery | PUBLISHED_HTML only. No application database or auth secret should be needed to render a public snapshot. |
| Studio service | Independent DB, private PROOFS, IDENTITY and HTTPS AUTH_ORIGIN. Test binding must return verified user and matching unexpired session. |
| Live Photos | All camera, compute, queue, biometric, gateway and real spending controls remain disabled until qualified. |

See registers/binding-references.csv for literal code references. This inventory does not prove a configured provider account. The isolated pilot has additional access controls and separate environment rules.
