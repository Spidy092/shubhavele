# Mallige Morning: clearly identify limited heading-language control

Owner-directed public UI quality reservation: [#111 comment 8071311965](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8071311965); exact base `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`.

## Confirmed source mismatch

On the exact base, `src/templates/mallige-morning/Invitation.astro` lines 75–77 exposes English and Kannada under a generic language group. Its only two paired `data-en` / `data-kn` nodes are the existing Wishes wall (line 201) and blessing (line 252) headings. The schedule, story, gallery and venue labels lack the paired attributes. Shared `src/templates/shared/invitation-client.ts` lines 1362–1379 switches only paired nodes and updates button pressed state. Mallige's existing wedding marker and shared initialization are present; no change to that mechanism is needed.

## Bounded correction

Add a visible “Wishes and blessing heading language” caption immediately above the existing language buttons in the same local wrapper. Associate the group with that caption using `aria-labelledby`. Preserve the two buttons, existing translated text, default selection, behavior, template media and styling. No full-locale claim, new translated content, app locale changes, or shared script edits.

## Verification

The exact three assertion bodies in the new Node source-contract test were evaluated in the V8 tool runtime against the fetched exact-base text and the prepared candidate text with equivalent basic assertion helpers: baseline 2 passed / 1 failed (missing accurate label), candidate 3 passed / 0 failed, no skips. This is a pure source check, **not** a Node test run or browser/render, viewport, assistive-technology, or deployed acceptance result.

The committed test is available to the designated runner: `node --test tests/dot-mallige-heading-language-scope.test.mjs`. Independent exact-head review and CI remain required before merge. No new test copy, runner, deployment, live mutation, provider, real data, private route, or release work.
