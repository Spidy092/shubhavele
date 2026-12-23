# 22 December 2026 · Phase 0 exact-tree local verification

**Scope:** Review commit `ca587e051d29f48ec95584a30b7995fb963a8de3`.
A disposable tree reconstructed from a prior archive and verified GitHub
blobs matched all 4,231 tracked files, modes and paths. Recomputing the Git
tree yielded `dc357fcf906c60ef944a9fd910156d24da49e890`. This verifies
the full source tree, not a fresh Git clone or its history. The
`package-lock.json` Git blob was
`7ec786b384a3a6bb3579ccf58b407f40b67f0d8e` before and after the run.

## Repeat locally

Use an authorized clean checkout of the pin, Node 24.24.0, npm 11.21.3,
Python 3.11+ with SQLite, and a populated cache for the exact lockfile.

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund --logs-max=0 --cache "$NPM_CACHE"
bash scripts/ph0/run.sh
ASTRO_TELEMETRY_DISABLED=1 npm run check
ASTRO_TELEMETRY_DISABLED=1 npm run build
```

| Check | Observed result |
|---|---|
| Lockfile install | Exit 0, 513 packages. An incomplete alternate cache failed with `ENOTCACHED` for `zwitch@2.0.4`; the populated cache succeeded. No lifecycle scripts ran. |
| Lightweight gate | Exit 0, 57 feature and 10 identity tests passed, none skipped. Checked 171 requirements/tickets, 129 scenario definitions, 23 decisions, API contract structure, and both isolated SQLite constraint/restore fixtures. Scenario definitions are not executed field scenarios. |
| Astro typecheck | Exit 0; 275 files checked, 0 errors, 0 warnings, 100 hints. |
| Astro production build | Exit 0; 42 pages in 11.44 seconds. Build only, no deployment. |

## Acceptance still open

- **Hosted CI and review:** No Actions run for this SHA and no matching
  open review-branch PR were found at verification. GitHub listed
  `protected: false` for both review and main; detailed protection and
  ruleset reads returned 403. Required checks and independent sign-off are
  not established. The release register had no approval row.
- **Rights:** All 748 lock inventory entries still read “Review before
  distribution.” Dependency installation and asset metadata cannot replace
  per-design and model/license/usage authorization (D18, D21, DEV-28).
- **Not run:** Full device/browser matrix, hosted provider or recovery
  validation, and release acceptance. No requirements, scenario outcomes or
  release records are changed by this evidence.
