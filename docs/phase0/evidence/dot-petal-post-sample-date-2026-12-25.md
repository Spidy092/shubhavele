# Petal Post: connect public revealed date to the existing sample preview

Owner-directed isolated template-editor consistency reservation [#111 comment 8072814812](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8072814812). Exact base: `7fab850412e9ed37ebb9150f0a55715c1fa19ba0`.

## Confirmed source gap

`src/templates/petal-post/Invitation.astro` base line 184 exposes an existing Reveal the date element with a time but no `data-event-date` marker. Sample date/time field line 517 and preview date line 526 are already wired. Shared invitation client lines 1453 and 1493–1499 show that the inline preview is always updated, but the separate time's datetime and text update only if it has the marker. The public wedding marker and existing input handler (shared lines 1534–1541) support the temporary as-you-type sample behavior.

## Exact correction

Add only `data-event-date` to the existing revealed time. No date-format, text, styling, media, venue, other field, shared module, route, or persistence changes. The shared update mechanism remains unchanged. Other decorative or static event elements are out of scope; this is not a claim that all sample surfaces update.

## Source evidence

Three exact test assertion bodies were evaluated in the V8 tool runtime using fetched pinned template text, unchanged shared client text and equivalent basic assertions. Baseline 2 passed / 1 failed (required marker absent); candidate 3 passed / 0 failed, no skips. Reversing the one marker restores the base template byte-for-byte. This is not a Node runner, browser, viewport, assistive-technology, or hosted acceptance result.

The committed source-contract test is available to the designated runner: `node --test tests/dot-petal-post-sample-date.test.mjs`. Independent exact-head review and CI remain separate. No new test copy, runner, deployment, live mutation, real data, account/persistence operation, or protected route.
