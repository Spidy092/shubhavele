# AT-A01 · Four approved occasion representatives, local

Exact tested review commit: [`5a9241f4bfb361a38a42428cb7a724ce2f1eb3e9`](https://github.com/Spidy092/shubhavele/commit/5a9241f4bfb361a38a42428cb7a724ce2f1eb3e9). Verified 504 source, asset and focused-fixture blobs; reused its exact 42-page build. Test environment: Chromium 141 at 390px (one related Naadu check also at 320px), local Workerd, disposable D1/R2, and a separate signed-out Delivery Worker. Identity and paid entitlement were synthetic fixtures; no real customers, charges, provider or hosted traffic.

| [D02](../registers/decisions.csv) occasion | Ordinary local evidence |
| --- | --- |
| Wedding · Naadu | Wedding filter, deliberate skip to details, transient demo wish, editable wedding ceremonies, and a signed-out render of the owner's saved details. An additional check preserved long Kannada/English names and kept the old private photo while publishing only the replacement. |
| Birthday · Woodland Birthday | Correct catalogue and editor category; ordinary v1 storybook layout, with the experimental private v2 route disabled. No extra required family roles. Demo wishes disappear on reload. |
| Housewarming · Nam Mane | [Existing native probe](../../../tests/at-a01-nam-mane-native.probe.mjs) retained the housewarming heading, optional host names, and event details. Demo blessing was transient. |
| Baby shower · Little Moon | [Existing native probe](../../../tests/at-a01-little-moon-native.probe.mjs) retained its baby-shower heading and open-ended optional names, without importing fictional parents or offering durable guest wishes. |

For each representative, no attendance/RSVP controls appeared. A host note was saved at v2, hidden and retained in the owner draft at v3, absent from the signed-out invitation, then restored by an explicit v4 republish at the same guest URL. Authored pages did not inherit demo identities or the demo wish wall. A host note is not persistent guest-wish support.

Local native commands used `NODE_ENV=test CLOUDFLARE_CF_FETCH_ENABLED=false PLAYWRIGHT_CHROMIUM_EXECUTABLE=<local Chromium>` and `node --test --test-concurrency=1 --test-timeout=120000`. Woodland, Nam Mane, Little Moon and the Naadu supported-fields check: **4 passed, 0 skipped** (53.77s); separate full Naadu catalogue-to-guest check: **1 passed, 0 skipped** (12.57s). First full Naadu attempt failed only because the probe used incorrectly cased exact locators for the demo wish input labels; product code was unchanged.

Additional isolated fixture Git blob IDs (not added here): Woodland `28025e4d9baa4a0a02eb94d7ac106092b7eb9437`, Naadu canonical `aa1481b6dd59c8bba5ce93ea84a5987d975c5afa`, Naadu supported fields `8c18786dfced0cad9310f518f03bd869da47e4f2`. Raw log SHA-256: four-case run `7d0c2f57f0d64a388e52e1f95acd8c6f1edb509d3c24f28a878602372fa00a3f`; Naadu canonical `835f003716b4309e33a8a4dcfdd1426fef156d9d475f3f0bc86898d8cdec21f9`.

**Formal [AT-A01](../registers/scenarios.csv) remains open.** It requires every approved launch template, not one per category. D18 still needs a named design manifest with rights and per-design parity (including editor, motion and applicable output). Catalogue or API inclusion is not launch approval. This result does not cover physical devices, other browser engines, real providers, or hosting.
