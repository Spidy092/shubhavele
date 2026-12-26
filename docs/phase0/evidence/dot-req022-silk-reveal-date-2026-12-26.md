# REQ-022: Silk & Kolam public revealed date

Exact source baseline `8bec2f2664dd9e12a4932eceb4c9d1beed9c3442`; controller reservation [#111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8084800773).

The native date disclosure at line 184 has no shared date-update marker. The temporary date input (598) and inline date preview (607) exist, and the ordinary shared wiring already selects one marker, then updates its datetime/text on valid apply and reset. This sample previously had zero markers. The existing mechanism is used by merged [#212](https://github.com/Spidy092/shubhavele/pull/212). Add one attribute to the existing native time element; its original datetime, date-only SSR/no-JS text and all other bytes are preserved. The enabled sample's existing date logic includes time after update/reset; initial native date-only text is not changed by source markup.

Independent source-contract assertions in V8 on pinned source and one in-memory replacement: baseline 4/5 (missing unique marker), candidate 5/5; reversing the one attribute exactly restores original source. Independent source reviewer verified zero open PR path overlaps across 55 current PRs and exact source handler/reset references. Native committed-source test `node --test tests/dot-silk-and-kolam-reveal-date.test.mjs` and full build requested from designated Agent3, not executed for this evidence. No actual browser/live revision confirmation.

Scratch date and footer dates remain static and outside this narrow correction. No venue, shared client, calendar action, artwork, audio, other fields, storage, payment, publication or real record change. No claim of whole-scene, saved draft, guest publication, physical-device, accessibility or formal REQ-022 acceptance.
