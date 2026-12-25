# Partial integration review, 25 December 2026

This branch is for local review only. Do not bulk merge it or deploy it. The owner authorized nine source merges into main, #140, #138, #137, #130, #129, #128, #127, #126 and #118. Each merge carries the Cloudflare Pages skip directive. Main eb31d6998eeb2652622494329ec813f5034c5e8b matches the checked candidate tree 5156eb217e56910f78444ac8b3545f465cddfa5a. Phase 0, build, Astro check, 23 Chromium checks and 44 native checks passed there. The one skipped album browser case passed in a separate three-test run with Chromium explicitly configured. A focused rerun passed 27 tests. Two existing whitespace findings in #118 and #129 evidence files remain.

## Review branch scope

The 21 draft heads below were combined locally. Each integration commit's second parent identifies the exact original head. Keep #21, #23 and #90 separate as historical work. Use the corrected #109 line for review instead of merging #103 directly. Do not change the formal requirement register based on this rehearsal.

- #117, #135, #142 cover language settings and calendar formatting.
- #119, #123, #132, #134, #144, #145 cover invitation editor and motion behavior.
- #120, #131, #143 cover handover and review.
- #121, #139, #147 cover customer draft recovery, dashboard and focus.
- #124, #136, #146 cover Studio events and accessibility.
- #125 supplies engineering queue evidence. #109 covers privacy, domain and overage corrections. #141 is the Google pilot candidate and needs separate security and account recovery review.

Commit 8b630b931550fa2b0f929a8b25bd8f31bfdeaa15 connects the private read adapter in the review branch and removes the test-only route overlay. A synthetic ownership transfer during a stalled private object write reproduced HTTP 201 and one slot spent. The insert now requires the invitation to still belong to the grant owner in the same SQL statement. The regression returns 404 and zero slots spent. The six preview tests passed. No claim of continuous custody or cross-store atomicity. Review cleanup of unreachable objects after interruptions and session changes separately.

Commit fd4e92d435d41e31b3a2dbf5d045a9a106f172c7 verifies the added catalogue version and handles optional Web Lock queues without skipping assertions. The initial build hit temporary filesystem quota. Moving dependencies to disk fixed it. Two TypeScript errors and one stale response-key expectation were corrected. The customer browser fixture failed during an overlapping rebuild and passed in isolation and in the final sequential run.

## Reproduce locally

Use Node 24.24.0, locked root and Studio service dependencies and installed Chromium. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to the local Chromium executable. Use a private temporary directory with enough free disk. Keep the build output stable while browser tests run.

```sh
base=eb31d6998eeb2652622494329ec813f5034c5e8b
git log --first-parent --format='%h %p %s' "$base"..HEAD
python3 docs/agents/agent-1/engineering-readiness-wave2/check-dispatch.py
bash scripts/ph0/run.sh
npm run build
npm run check
node --test --test-concurrency=2 $(git diff --name-only "$base" HEAD | grep -E '^tests/.*(test.mjs|integration.mjs)$' | grep -vE '^tests/(application|preview-inflight-revocation.workerd)\.test\.mjs$') tests/preview*.workerd.test.mjs tests/application.test.mjs
node --test --test-concurrency=2 $(git diff --name-only "$base" HEAD | grep -E 'browser\.(cjs|mjs)$')
node_modules/.bin/playwright test tests/guest-naadu-discard-race.spec.ts tests/guest-naadu-editor-connected.spec.ts tests/save-date-personalization.spec.ts
```

Dispatch and Phase 0 passed. The build generated 43 pages. Astro reported zero errors, zero warnings and 165 hints. The final native run passed 76 tests, the browser script lane passed 24 and Playwright passed 14. No skips in these runs. The browser script lane ran before the preview route edits. Preview behavior was verified separately against the edited route.

Review each dependency stack independently before proposing main changes. No new provider connections, migration execution on hosted databases, billing, biometric processing, real OAuth, live storage tests, independent design acceptance or release approval. Retain the existing production configuration. Rollback for the rehearsal is to leave main untouched and discard the candidate from consideration.
