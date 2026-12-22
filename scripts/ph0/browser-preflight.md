# Browser prerequisites for the local full runner

Run this separate check after restoring the pinned dependencies, **before**
the full local run:

```sh
node scripts/ph0/browser-preflight.mjs && bash scripts/ph0/full.sh
```

The checker does not install, launch or contact anything. It checks the
executable file selected by the locked Playwright dependency for each
browser entry point. Missing package, unsupported managed executable
resolution, missing managed binary and inaccessible override are separate
blocking errors; nothing is silently skipped. It uses the pinned registry
to distinguish Chromium's headless shell from the normal executable and
fails closed if that registry changes.

Normally provide a pre-provisioned Playwright cache for the lockfile and
platform. Use an absolute `PLAYWRIGHT_BROWSERS_PATH` or `0` (package
local). With a separately installed Chromium, set an executable in both
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` (customer, catalogue, Chromium project)
and `CHROME_BINARY` (Photo Studio desk, album PDF, and Studio QA).
The Phase 8 helper alone falls back to `CHROMIUM`, but standalone Studio
QA does not. Prefer absolute overrides: Studio QA runs from `studio-source`
rather than the repository root. None of the Chromium overrides replaces
the mandatory managed Firefox and WebKit in the full runner.

A successful result only means the required files exist and are marked
executable. Launch, system dependencies, browser behavior, hosted service
readiness and device QA remain separate. Run the preflight regressions
with `node --test scripts/ph0/browser-preflight.test.mjs`.
