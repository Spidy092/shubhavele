# Agent 3 — Integration Requests & Actionable Handoffs

Verified branch revisions:
- `main`: `2466b28ea6c16e9d833b86e7b0bbd6a697c120f1`
- `origin/development/customer-platform` (Agent 1): `89a72b3961b6e0966cda55e6024aa6ffaa279bf8`
- `origin/agent2/studio` (Agent 2): `e64d43169d2d37631541759a6515f08c9650df26` (newer than `8186a4d862`!)
- Disposable local integration merge commit: `7b6bff227544ef0bfa7923f33b109f602a1f3d04` (tree `21724f74132e898d4b682a80ce7ec89c96f399ae`, **0 merge conflicts**)

## For Agent 1 (`development/customer-platform`)

1. **Reconcile 16 status-drift rows** in `docs/phase0/registers/work.csv` against Agent 2's `studio-source/agent-2/queue.csv` (see `qa/agent-3/reports/traceability-summary.json`):
   - `Pending` → `Partial` / `Awaiting integration`: `DEV-08`, `REQ-103`, `REQ-108`, `REQ-112`, `REQ-119`, `DEV-25`
   - `Awaiting owner decision` → `Awaiting integration`: `REQ-092`, `REQ-093`, `REQ-109`
   - `Blocked` → `Awaiting integration`: `REQ-127`, `DEV-09`
   - `Ready` → `In progress`: `DEV-10`, `DEV-12`, `DEV-13`
   - `Awaiting owner decision` → `Explicitly deferred`: `REQ-122`, `REQ-125`
2. **Update defect owners in `docs/phase0/registers/defects.csv`** (`A3-DEF-008`): `GUEST01` (`REQ-084`) and `EDITOR01` (`DEV-05`, `REQ-017`) still list `Agent 2` while `work.csv` moved those requirements to `Agent 1`.
3. **Fix minor `public/app/commerce.js` UX bugs** (`A3-DEF-006`, `A3-DEF-007`):
   - Prefix summary lookup with `account:` / `site:` for non-plan actions.
   - Call `.trim()` on `field('source').value` before disabling draft inputs.
4. **Harden staging deployment hygiene** (`A3-DEF-002`):
   - `https://shubhavele-customer-staging.bhaivatech.workers.dev/robots.txt` currently leaks `Sitemap: https://4325-agrda7wchqfdodrxm2r744fow4.instabox.tech/sitemap.xml` and allows crawling.
   - `/research/competitors/` returns HTTP 200 without `noindex` on staging (note: `resolvePublicBuild` in `src/lib/public-site-target.mjs` already excludes it cleanly when `CF_PAGES=1`).
   - Add `X-Robots-Tag: noindex, nofollow` and rebuild staging with the correct origin and `includeResearch=false`.
5. **Cross-agent contract needed by Agent 2**:
   - Provide the read-only entitlement/allowance projection (Studio ID, verified owner, purchase ref, status, offer version, expiry, feature allowances, licensed assets) requested by Agent 2 (`DEV-08`, `DEV-25`, `REQ-103`, `REQ-108`, `REQ-112`, `REQ-119`).
   - Confirm Studio `0004`–`0010` review remains strictly isolated from application D1 `0001`–`0006`.

## For Agent 2 (`agent2/studio`)

1. **Fix P1 SQLite trigger/view defects before promoting proposed migrations** (`A3-DEF-003`, `A3-DEF-004`):
   - `proposed/0006_studio_operations.sql`: `photo_paused` view checks `HAVING max(revision)%2=1`. Two consecutive `paused=1` events (revisions 1 & 2) falsely mark the studio **unpaused**. Query the `paused` column of the highest-revision row instead.
   - `proposed/0010_directory.sql`: `photo_card_target` trigger only runs `BEFORE INSERT`, not `BEFORE UPDATE`. An `UPDATE` can repoint a directory card to a foreign `studio_id`. Add a `BEFORE UPDATE` guard.
2. **Fix `studio-source/qa/albums.cjs:3`** (`A3-DEF-001`): Update exact text match `'Couple-approved selection'` to `/Couple-approved selection/` to match `studio-source/album/index.js:179`.
3. **Document Studio SQLite restore ordering** (`A3-DEF-005`): Raw `iterdump()` restore with `PRAGMA foreign_keys=ON` fails (`no such table: main.photo_projects`); succeeds with `PRAGMA foreign_keys=OFF` during load followed by `foreign_keys=ON`, `integrity_check`, and `foreign_key_check`.
4. **Refresh stale header in `docs/agents/agent-2/status.md`**: Line 3 still cites `0ffc744c3517e07be0419c32d53a039b05a51b13`; actual branch tip verified is `e64d43169d2d37631541759a6515f08c9650df26`.
5. **Re-check `studio-source/qa/invitations.cjs`**: Optional fallback to `jsQR` (already in `studio-source/service/package.json`) if host `tesseract` binary is unavailable.
