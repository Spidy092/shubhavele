# Royal Nikah Emerald: hide nonfunctional scriptless guest affordances

Owner-directed public guest UI reservation [#111 comment 8073603109](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8073603109). Exact base: `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`.

## Confirmed source gap

The base `src/templates/royal-nikah-emerald/Invitation.astro` line 200 contains a native Reveal the date disclosure. Its adjacent timer (line 201) contains literal placeholders, and its public sample wish form (lines 391–408) needs JavaScript. The unchanged shared invitation client lines 1382–1405 wire the sample wish form and lines 1408–1448 populate the timer. The template sets `.js` at line 60 and invokes the existing shared initializer at lines 498–502. The original leaf stylesheet's no-script guard lines 148–150 hides the opening overlay but not these two nonfunctional affordances.

## Exact change

Extend that same CSS selector list with `html:not(.js) .rne .round-count` and `html:not(.js) .rne [data-wish-form]`. CSS-only, scoped to this template and the absence of script. The native date reveal, static sample wishes, event information, all markup, artwork, music, links and JavaScript behavior remain unchanged. No claims for failed scripts after the existing inline class marker executes.

## Source evidence

The three exact committed test assertion bodies were evaluated against the fetched pinned base and prepared candidate stylesheets plus unchanged template/client text in V8 using equivalent basic assertions. Baseline 2 passed / 1 failed (required guards absent); candidate 3 passed / 0 failed; no skips. Reversing the one selector-list extension recreates the base stylesheet byte-for-byte. All 52 active PR changed-path sets had been checked at reservation with zero overlap in the allocated leaf paths.

The committed checks are available to the designated runner: `node --test tests/dot-royal-nikah-scriptless-guest.test.mjs`. This is source-only evidence, not a native Node runner, CSS render/browser/mobile/AT validation, deployed proof or formal acceptance. Independent source review and exact CI remain separate. No new runner, new test copy, protected operation, real guest submission, live mutation, provider, payment or deployment.
