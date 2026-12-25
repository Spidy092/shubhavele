# Printable account replacement for #90

Original 8ef54b30bf5f5dbedf51d252770b990e6eb72c11 depended on b04aa20a7b919adb03f6ed48059ed6e74a2eb682, verified ancestor via #83 (ee62746). Recovered 2fa4985 from b946df8ba3337c726b5099fb2f43b9299ff2be7d and added failure recovery and rendered capture. Tested source head a00a0ae876a15c460310a9aaacb4b00abdc4d830. Files are src/printable/local-astro-integration.mjs, src/printable/normal/AccountEntry.astro, src/studio/printable-owner-account-entry.mjs, tests/printable-protected-editor.workerd.test.mjs, tests/printable-normal-entry.workerd.test.mjs and this report.

REQ-077, UX-01 and D04/D09/D10/D18 preserve rights and private access boundaries. The existing local card passes undefined brandUrl explicitly. No artwork or invitation edits. The existing dashboard style is reused. Only the opt-in apex build probes for a matching verified owner, bounded expiry, release fingerprint and private capability. The fixed editor link rechecks before navigation. Denial or a failed check hides the link until a successful refresh. The protected Worker remains responsible for entitlements and private assets. Descriptor and alias tests retained. No export, checkout or release approval.

Keep PRINTABLE_OWNER_LINK_BUILD absent pending current private manifest verification and independent design review. Omit the flag or revert the candidate to remove discovery. Revocation requires Worker controls. Retire stacked #90 only after acceptance.

## Local verification on 25 December 2026

Base origin/main fbad1ae8f9d39c810159d0aec9f75a4334860bf4. Compared #111 reservations and open PRs. Node 24.22.3, locked npm ci with writable cache /tmp/npm after default cache mkdir failed. System Chromium via STUDIO_CHROMIUM_PATH and PLAYWRIGHT_CHROMIUM_EXECUTABLE. Synthetic accounts, intercepted provider traffic and disposable local workerd/D1 only.

| Command | Main | Google | Printable | Detached combination |
| --- | --- | --- | --- | --- |
| bash scripts/ph0/run.sh | pass | pass | pass | pass |
| npm run check (errors / warnings / hints) | 1/0/162 | 1/0/162 | 0/0/162 | 0/0/162 |
| npm run build | 43 pages | 43 pages | 43 pages | 43 pages |
| Auth including Playwright | 36/36 | 43/43 | — | 43/43 |
| Printable first run | 12/13 | — | 13/14 | 13/14 |
| Printable normal entry isolated after fixture changes | — | — | 2/2 | 2/2 |

No skips. Main and Google share only TS2345 at src/printable/normal/AccountEntry.astro line 21 (brandUrl missing). Review printable first. No new diagnostics. Combined worktree fe4e008cf74dff403693b9686d2715d5537082d4 contains both source sets and no published integration branch. Checks and build repeated after timing edits. Documentation added separately.

```sh
node --test --test-concurrency=1 tests/auth-workerd.integration.mjs tests/auth-email-retry.test.mjs tests/operator*workerd.test.mjs tests/studio-auth-boundary.workerd.test.mjs tests/customer-auth-entry.browser.mjs
node --test --test-concurrency=1 tests/printable*workerd.test.mjs
node --test tests/printable-normal-entry.workerd.test.mjs
```

Only the separate local preview failed initially. Main and printable timed out restoring within the nine-second lease. Combined timed out waiting for the first save. Extending the synthetic restore lease to 45 seconds with unchanged five-second tolerance then exposed a two-second deadline before D1 reached the insert on both. Allowed 20 seconds for setup and kept the proxy waiting until after expiry, checking 403 and unchanged version count. Reran only this file in isolation. All other printable tests passed unchanged, including 5/5 protected tests on each candidate containing printable. No production timing changes.

Five-width Chromium coverage (320, 360, 390, 768, 1440), axe on protected entry and editor, denied accounts, delayed stale response, failed recheck and recovery, navigation and revoked session. Project Impeccable detect --no-config --json returned [] for the entry module and captured entry HTML fragment. This excludes full-page design approval. No merge, deployment, production configuration or real account testing.
