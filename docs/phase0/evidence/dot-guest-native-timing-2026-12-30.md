# Ordinary guest-local Naadu native timing integrity

30 December 2026 IST. Exact #111 reservation [8212312680](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212312680), adjacent test-only [8212485517](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212485517), [8212489826](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8212489826). Existing ordinary signed-out browser-local Naadu only; separate from signed-in #682, no storage schema, lock policy, authorization, account API, provider, payment, media, deployment or canonical tracker changes.

## Causal red

Exact main 28dff07f85bcd42692d26e8036adf751fa5989b8, existing `src/studio/guest-naadu.js` 2ae611e83d809afe3a331e4086b0f2cd59931e79. #689 NEVER MERGE [CI52695034647 job163080697555](https://github.com/Spidy092/shubhavele/actions/runs/52695034647/job/163080697555) actual **0/5**. Compiled ordinary guest static app, real Chromium 390×844, actual localStorage and browser Web Locks with fictional data. All four saved event/ceremony native date/time values became blank while native segmented input was still incomplete (value empty/badInput true), persisted localStorage version increased. Event date version3 value "", event time version4 "", ceremony date version7 "", ceremony time version9 "". Fifth actual held Web Lock case: earlier title save queued, partial native time Delete queued blank, releasing lock persisted version5 time="" and no visible receipt transition from existing Saved. Genuine data loss, not fabricated mock storage outcome.

## Exact product correction

#690 candidate source-only cf3f1c4e23cc8bc96b15ec178813db998674aee2. Existing guest timing input preserves last complete model date/time when native badInput; forwards keyup-only validity changes without converting incomplete blank to deliberate clear. Existing local save rejects capture while any timing segment incomplete; prior valid captured Web Lock transaction can commit actual earlier snapshot but cannot clear warning/unsaved controls for newer incomplete input. Existing preview refuses/focuses invalid field; sign-in and account-save controls retain existing unsaved guard. Existing ceremony Add/Move/Remove cannot redraw away incomplete ceremony date/time; valid completion/intentional blank and later structural edits remain canonical. No storage transaction, conflict fence, owner scope, pending account claim/retry semantics or API change. User-facing notice/aria-invalid use existing local error region; storage-unavailable refresh warning preserved.

Exact final source/test blobs:
- `src/studio/guest-naadu.js` `5a423c7f8ed2014b7de0097847c54645a93cca69`
- `src/pages/app/index.astro` `f374db0e08a934f2cbe59bbdb8fabba6f3a5a01c`
- `workers/shared/invitations.mjs` `11b39107850e47b1b76f49031991f0575ecd19ce`
- `playwright.config.ts` `0d5394a7442b01760940aba577f3abc80e46787b`
- `package-lock.json` `7d0ea766868447205925898ca2dcd6b8c37f4f70`
- `tests/guest-naadu-native-timing.spec.ts` `094908f98d015347e7ea15ad6d1ca349339efda3`
- `tests/guest-naadu.spec.ts` `8663e15b3dddd51db8836922b003f8b4b827c993`
- `tests/guest-storage-warning.spec.ts` `dfd9953af63a1c4255c137445bd17d9bbf821fa0`
- `tests/guest-naadu-discard-race.spec.ts` `ddc9349cf896f3d39544ad05c104384ae1ff59bd`

## Actual native green and retained regression rerun

Actual locked local static build/Playwright Chromium, real localStorage and browser Web Locks, read-only fictional signed-out API fixture, no actual user account/real external provider or outbound traffic. Existing claim regression fixture uses its prior fictional account path only. No real payment or network/media retrieval.

First exact corrected #691 NEVER MERGE 947862ef17550f6e2f299a935cca5e7c43c03a9d [CI52695511479 job163082227493](https://github.com/Spidy092/shubhavele/actions/runs/52695511479/job/163082227493) **8/14 PASS**:
- All five new causal cases 5/5 passed. The four partial native date/time inputs retained exact before snapshots with no local version increment (event date v2 2027-02-03, event time v3 09:30, ceremony date v6 2027-02-03, ceremony time v8 09:30). Invalid aria feedback, Latest changes not saved, sign-in disabled, preview refused/focus invalid; ceremony Add/Move/Remove blocked with exact saved storage unchanged. Explicit valid date/time correction, reload, then intentional blank each persisted exactly one version, same draft ID; sign-in re-enabled and no account writes.
- Real Web Lock held earlier title then later native partial time; after releasing, earlier title persisted exactly one version, previous full time09:30 retained, no false Saved receipt. Valid correction saved exactly next version. No outside/write endpoints.
- Existing guest claim/reopen/retry 1/1 and two actual discard Web Lock tests 2/2 passed; exact existing tests unchanged.
- Six existing guest-storage-warning cases failed before behavior at shared stale historical heading "Start your invitation" rather than current mounted "Create your invitation". No storage behavior asserted failed. Exact retained actual prior failed output.
- Full Astro check 1281 files, 0 errors/0 warnings; full build 42 pages.

Final exact #690 test-only head8ee8fc680043c14b12df99ce07aaf27c00e284f2 (product blob unchanged) replaces only obsolete expected heading at setup line23 and post-reload line48 in existing guest-storage-warning test. No product or behavioral assertion changes. #691 exact final verifier 79a114e5ab2d3c9ac3c93ca8bd8dcfe78e363892 [CI52696086934 job163084108503](https://github.com/Spidy092/shubhavele/actions/runs/52696086934/job/163084108503), **6/6 PASS** (9.4s): blocked storage, missing Web Locks, actual local reload, late quota failure, no-saved-copy and cannot-recheck-copy warnings; full build42 pages. Earlier 8 passes on exact same product/new focused/claim/discard source reused; 14 unique actual bounded scenarios across two corrected runs, not a single 14/14 claim.

Independent source/review/controller disposition pending. No hosted, physical-device, broader account recovery or formal gate acceptance claimed.
