# Customer create-intent incremental retired-design recovery evidence — 2026-12-25

Original test base `d690bac463adc4cef71654c975a28b91972974d9`; original PR #82 `ffd64ab9c0b7d5693345994f5219cc190068a125`. Initial replay found both modified source blobs unchanged on main since the original merge base. Recovered 51 application/test/migration files and 13 additional normal /app Astro/CSS/brand files via authorized GitHub connector; verified original 64 Git blob hashes. Private Git clone unavailable. The initial detached candidate replayed nine original PR paths; these have since merged to main. Native primary 3/3 passed and reduced /app build succeeded on initial candidate. Independent Agent 2 review then reproduced a genuine stale-catalogue retired-design issue: an actual native Worker returned plain 400 `invalid_template` before mutation, but the pending browser marker stayed locked across retries/reload with zero invitations.

## Scoped correction

- The dedicated create-intent route now authenticates and fences the exact owner/session, computes the same deterministic id, and checks the owner's existing intent row before assessing current catalogue availability. Replays an exact existing retired-design row without changing its saved draft; rejects mismatched template replays. Legacy route is unchanged.
- If the template is unavailable and no existing intent row was found, the route returns a 400 `create_intent_template_unavailable` with `noWrite:true` and exact authenticated owner, template and intent IDs. This proves only that this invocation did not start a draft, not that an earlier uncertain invocation cannot later commit.
- The dashboard releases the persisted marker only for the first send allocated by this tab, on that exact direct POST receipt. Refreshes catalogue and restores keyboard selection focus. Old plain 400, malformed or mismatched receipt, and all previous/reloaded/ambiguous attempts remain pending. A later no-write receipt on an earlier ambiguous attempt gives explicit support/retry guidance; no generalized cancellation, durable tombstone, new migration or deletion.
- Existing retired row readback is verified; this does not assert a withdrawn renderer is editable, marketable or publishable without its separate rights/release policy.

New exact Git blob hashes:
- `workers/application/index.mjs` `d8b99ce5611f3f0303eca43a9ef69726f3f1b6f8`
- `public/app/studio.js` `d96aab764830a50e76eabadb2f52029ddf55967c`
- `tests/customer-create-intent.workerd.test.mjs` `372ce9d977ef118d56d8045a1e5e65d939f998a1`

## Corrected local evidence

Node 24.24.0, Miniflare 5.20261210.0, esbuild 0.28.2, Better Auth 1.7.30, jose 6.3.1, Playwright 1.65.1, Astro 7.4.13, npm-provided Chromium 158.0.8127.0. No real customer data or provider requests.

- `node --check workers/application/index.mjs; node --check public/app/studio.js; node --check tests/customer-create-intent.workerd.test.mjs`: pass.
- `ASTRO_TELEMETRY_DISABLED=1 ./node_modules/.bin/astro build`: reduced actual /app route 1 page, **2.95s**, source JavaScript checked equal to dist via `cmp`. This isolated exact-source route build does not include complete repository configuration and all other routes.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/tmp/chromium CUSTOMER_CAPTURE_DIR=<local synthetic captures> node --test --test-concurrency=1 tests/customer-create-intent.workerd.test.mjs`: **4/4 pass, 0 failures, 0 skips, 67.30s**. Native owner-scoped D1/R2 concurrent creation, replay, legacy behavior, revoked/expired session, authenticated retired no-write receipt and exact old row replay. Actual /app Chromium catalogue/list recovery and lost-acknowledgement, deliberate distinct creation, keyboard, widths 320/360/390/768/1440, scoped axe; native signed-in A/B late response rejection and mask; new stale-catalogue first-send unavailable selection with actual native exact receipt unlocks and reselects, while synthetic old-Worker plain 400 and later native definitive no-write on a reloaded earlier ambiguous intent retain stable pending ID and locked selection. Original PR evidence screenshots preserved and eight new local synthetic regression captures recorded for existing UI cases.

No source/runtime mount beyond the scoped create-intent correction. No full repository build/CI, deployment, provider operation, prod migration, release/acceptance or general unresolved-intent cancellation claimed. The earlier ambiguous case requires a durable cancellation protocol and separately reviewed UX/retirement policy before cancellation can safely be offered; this remains a documented gate. Independent integrated review of the corrected candidate required.

## Fresh-main coordination and incremental scope

On recheck, main is `b98f55c901ab30599a2a3f4b06324dca464b2d53` (PR #47 merge); original PRs #82, #89 and #47 are already integrated. The three original #82 source/test Git blob IDs at this main match the exact old baseline. All 64 original recovered application, test, migration, Astro/CSS and branding Git blobs were reread at this new main and matched, zero differences or unavailable files. The three corrected source/test blobs above are the same exact bytes used by the recorded 4/4 focused run. The test evidence therefore covers this unchanged dependency closure; no new full checkout/build or combined repository CI is claimed.

Compared all six then-open PR path lists (#110, #103, #109, #90, #23, #21) and twenty remote agent/relevant Customer branches; no overlap with these four incremental paths was found. This detached candidate adds only the exact three retired-design functional/test corrections and this evidence file on the fresh parent, not duplicate original PR paths or changes to #47/#89. No ref update, merge, deployment or production action. Recheck current main, branches and independent review before publication.

## Reparented review candidate after additional controller merges

At 07:42 UTC main `fbad1ae8f9d39c810159d0aec9f75a4334860bf4` already includes original #82, #89, #47 and controller merges #112–116. All 64 original recovered fixture base blobs were reread and match again, no differences or missing files. Corrected three source/test blobs remain byte-identical to the previous 4/4 run and independent Agent 2 review. Nine then-open PRs (#119, #118, #117, #110, #103, #109, #90, #23, #21) and 35 active agent/dot/customer branch comparisons were checked; no overlap in these four paths. Coordination ledger #111 reserves this exact scope. This is an incremental review-only commit with Cloudflare Pages skip prefix, not a duplicate merge, full CI pass or deployment authorization. Keep ambiguous cancellation/release gates documented above.
