# Ordinary guest-local valid-save receipt integrity

30 December 2026 IST. Exact #111 reservation [8212710574](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212710574). After merged #682/#690, same existing guest-local valid draft storage flow only. No new schema, storage/lock mechanism, revision contract, conflict fence, auth/claim or live operation.

## Actual causal red

Exact merged main 442e16be85f26652f238db41ebee32f0d5a6fab5, guest source5a423c7f8ed2014b7de0097847c54645a93cca69. #692 NEVER MERGE [CI52697575102 job163088958091](https://github.com/Spidy092/shubhavele/actions/runs/52697575102/job/163088958091) actual **0/2**. Read-only fictional signed-out API fixture, actual compiled local Naadu, actual Chromium390×844 localStorage and native Web Locks, no fabricated storage receipt:
- After earlier complete title/names at local version2, held real Web Lock then user fills a later valid title. Native queue pending confirmed, exact previous persisted version/title unchanged, but receipt still "Saved on this device".
- Two real Web Locks: first held, earlier title save queued, second holder queued ahead of subsequent later name save; release first. Actual earlier title commits version3 while later names still old in localStorage/pending behind second held lock, but UI still says "Saved on this device". Clear causal false save receipt without inferred data loss.

## Exact correction

#699 source candidate279d12927089bf45dc0ad815d82255991445baf8, same underlying base. In-memory latest queued save receipt counter only, no persistent record field. On every valid local queue enqueue immediately mark unsaved and show "Saving on this device…" through existing controls; no false retained Saved status while actual write waits. Actual earlier successful transactions still advance their exact existing local version; only latest queued receipt may clear unsaved/send-ready controls and show Saved. Existing incomplete native timing guard remains prior to receipt check, existing conflict/quota/discard and account claim logic retained. Save status does not overwrite active discard notice. Editing remains available while pending, account sign-in/save controls use existing unsaved gate. No change to local lock scheduling, canonical snapshot, storage keys, writes, IDs or version increments.

Exact final source/test blobs:
- `src/studio/guest-naadu.js` `4dd860340787a041a4af4952bca49f8f5df752f7`
- `src/pages/app/index.astro` `f374db0e08a934f2cbe59bbdb8fabba6f3a5a01c`
- `workers/shared/invitations.mjs` `11b39107850e47b1b76f49031991f0575ecd19ce`
- `playwright.config.ts` `0d5394a7442b01760940aba577f3abc80e46787b`
- `package-lock.json` `7d0ea766868447205925898ca2dcd6b8c37f4f70`
- `tests/guest-naadu-valid-save-receipt.spec.ts` `c1806019db2d5ed022b3b8f7ff4cd57f73c4ea1c`
- `tests/guest-naadu-native-timing.spec.ts` `094908f98d015347e7ea15ad6d1ca349339efda3`
- `tests/guest-naadu.spec.ts` `8663e15b3dddd51db8836922b003f8b4b827c993`
- `tests/guest-storage-warning.spec.ts` `dfd9953af63a1c4255c137445bd17d9bbf821fa0`
- `tests/guest-naadu-discard-race.spec.ts` `ddc9349cf896f3d39544ad05c104384ae1ff59bd`

## Actual native green

First #700 corrected verifier [CI52697989952 job163090292210](https://github.com/Spidy092/shubhavele/actions/runs/52697989952/job/163090292210) stopped before native browser at test-only TypeScript optional `q.pending` (ts18048), no product assertion reached. Retained actual failed log. Candidate65f3fa2acc566edc1d9c1ad47a4a1dc8d593e85d updates only fixture `(q.pending??[])` to treat missing list as not pending; source unchanged and native assertions unchanged. Exact final verifier #700 NEVER MERGE a17d20bfeae008d340e0f05de370a5be93e8adf0, [CI52698350169 job163091438095](https://github.com/Spidy092/shubhavele/actions/runs/52698350169/job/163091438095): **16/16 PASS** in 37.3s, actual full Astro check1287 files 0 errors/0 warnings, full build42 pages. Locked current source local browser fixture, no real accounts/media/network/provider/deployment.

- New focused actual 2/2: single held valid title write leaves exact prior persisted version2/title and displays Saving; title remains editable, sign-in disabled until actual lock releases, exact next version/new title acknowledged and reload matches. Two actual sequential locks: earlier title writes exact version3, later names still old in localStorage and newer save pending. UI remains Saving with no Saved transition until second lock releases; newer names remain editable and present in DOM, sign-in disabled. Final exact version4 includes both edits, same local draft ID, Saved only after latest ack; reload exact persisted data, sign-in enabled, no account writes or outside requests.
- Entire affected existing regressions on exact same corrected product: all five native date/time/held earlier ACK data-integrity cases, two actual Web Lock discard/other-tab concurrent tests, one existing local claim/reload/retry and six storage-warning/quota/reload cases passed in the same run (14/14 adjacent).
- Relevant current main after concurrent unrelated integration 19367c3e68c305159dca156afffa13ecf537b4fd retained exact preimage guest source, app shell, shared renderer, Playwright config, lock, public/app/studio.js and guest-entry blobs; no conflict with this scope.

Independent/controller disposition pending. Local-only, no hosted/physical actual device or formal AT-B01 acceptance claim.
