# Collision-safe V4 guest navigation labels (2026-12-28)

Controller #111 exact reservation 8147062064; SW original observable gap 8146849037. Main 2b8ddb957286c8396a1c63f3e9fcc0b8a22a1288, old renderer blob 1cacc9024f2a23310874b96131db51d0af474658 and source candidate 11b39107850e47b1b76f49031991f0575ecd19ce. Existing theme dependency 9d7db1a86366d849b96f08abd22a74b9cab65664. All 82 open PR filename inventories complete; subsequent #416 isolated verification paths disjoint. No competing writer.

V4 guestNavigation previously numbered duplicate literal labels independently, so three visible headings Story, Story, Story (1) generated link labels Story (1), Story (2), Story (1). Stable target IDs were different but the visible/accessibility link names collided. Reserve all visible literal label keys first, then allocate duplicate suffixes skipping reserved and already used keys. Compare collapsed whitespace for link names without changing any literal heading or section data. Ordinary noncolliding numbering remains 1,2, preserved order and target IDs. Hidden/empty sections never reserve labels; built-in Event details and nested literal suffixes also avoid collisions. Only V4 guestNavigation projection changed; no pinned renderer activation, publication, fixed-position policy, content data, permissions or other shared backend change.

Actual complete renderer source and exact theme dependency exercised through Node in memory (only import locators replaced by data URLs):
- baseline: 2 PASS, 3 FAIL (literal suffix, built-in/nested suffix, whitespace-equivalent literal collisions).
- candidate: 5 PASS, 0 FAIL; exact original literal headings and snapshot unchanged; unique projected names and original target IDs; hidden/empty and reordering stable.
- 58 complete old/new HTML byte-identical controls (all 29 existing themes × V1 and ordinary V4 no collision). This is source-local render evidence, not browser accessibility completion.

Exact runner `node --test tests/dot-v4-navigation-label-collision.test.mjs`. SW owns separate actual native keyboard/browser test on the final candidate. Author native NOT RUN: no usable local Chromium/checkout. No actual public deployment or full AT-A05 acceptance.
