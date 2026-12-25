# Google authentication replacement for #23

Reviewed d08ceaf362a9d5cc478cc5ab4ecb77287a980516 and 8d5d81cd9b2d83cf63d40ad68393e359b742074a. Recovered 0bde90d and added independent-session logout coverage. Tested source head 35bce5a0a1fe568bf854a0207fa071e9c24dc0ba. Changes confined to workers/application/{auth,google-owner}.mjs, tests/{auth-workerd.integration,customer-auth-entry.browser}.mjs and this evidence directory (including pr21.md).

## Decision boundary

D08 requires provider qualification. D12, D16 and REQ-025 preserve direct signup, password recovery and separate Studio access. D16-A and REQ-127 require verified purchase and team activation. The 25 December owner record and decisions-log.csv give no wider Google activation instruction. docs/phase0/evidence/2026-12-23-pending-feature-dependencies.md describes a Google-first launch. docs/phase0/policies/google-first-owner-review.md explicitly disclaims approval. The later #23 body reports owner testing only. #104 and docs/agents/agent-4/continuity-2026-12-25.md report an enabled capability. Agent 3 #110 defects.csv A3-DEF-022 identifies the unresolved gate. None verifies a working callback or establishes final audience.

Keep activation off. Credentials alone no longer enable production Google. The optional approved apex pilot requires an explicit switch, verified local identity and exact owner bindings. No implicit signup, reassignment, provider token persistence or admin assurance. The database key serializes competing new owner links. Existing Google-only users outside the pilot would lose Google sign-in. Verify recovery readiness and account inventory before any rollout. Mailbox reset preserves the existing identity. Keep A3-DEF-022 open pending authorized end-to-end verification. Retire #23 after replacement acceptance. Withdraw before rollout or keep Google disabled during a reviewed revert since old defaults can reopen signup.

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

## Follow-up after #140 merged

Verified main 10d50d593dd35134fd64229730fd9ce922141d88 plus #141 source e62ff81ad3f2c203e93a3b5eaf9f51422b388134 in detached local merge 063385287837769afa7cdebee556752e25de8d3e. Phase 0 passed. The earlier printable TS2345 is resolved on this base. Astro checked 803 files with 0 errors, 0 warnings and 165 hints. Build produced 43 pages.

Run in order with PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium and locked dependencies.

```sh
bash scripts/ph0/run.sh
npm run check
npm run build
node --test --test-concurrency=1 tests/auth-workerd.integration.mjs tests/customer-auth-entry.browser.mjs
```

Initial pre-build attempt passed 14 native tests and failed the browser fixture on missing dist/app/index.html. After building, 15/15 passed with zero skips including Chromium at 320, 360, 390, 768 and 1440. Git merge-tree also found no textual conflict with #180 at 37e3e32fb0b8fffb277cdab072c0e31395904320. That separate branch was excluded from this test run. This follow-up adds evidence only. Keep Google activation off and A3-DEF-022 open.
