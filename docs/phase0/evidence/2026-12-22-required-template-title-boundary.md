# Required-title validation across saved, frozen and guest invitation states

Review pin: [`a51b81085fa4f9c633dd81e97516e6263c2834eb`](https://github.com/Spidy092/shubhavele/commit/a51b81085fa4f9c633dd81e97516e6263c2834eb); actual customer Worker `42e94c9c1b1731ce4b0027b0bde650c9abbccb21` and separate delivery Worker `a88a57f2c60ea1be53645a09cfa1788e64caf425`. This adds native local evidence for an existing REQ-034 rule; it does not add fields or make titles mandatory while saving incomplete drafts.

For Naadu and Woodland Birthday v1, the same verified fictional owner could save an incomplete title privately. Whitespace was normalized to empty. Owner render and share returned 400 before a revision or preview credit was created, and signed-out local delivery had no page. A corrected plain title was normalized, acknowledged, previewed and frozen for the exact template and existing 1/1/1 pins.

The disposable fixture seeded an existing synthetic entitlement for each valid revision, not a checkout or provider call. The normal publication queue and separate R2-only delivery Worker produced a signed-out page. Saving a later blank title still updated only the private draft; sharing or publishing it failed with 400. Previous share and guest HTML and guest ETag remained byte-identical. No replacement revision, grant, order or publication job or outbound call occurred.

`TMPDIR="$PWD/tmp" node --test --test-concurrency=1 --test-timeout=150000 tests/template-required-title.workerd.test.mjs`: **1 passed, 0 skipped** (23.24 s total). Node 24.24.0, Miniflare 5.20261210.0, four actual application migrations. No hosted or physical device test, payment acceptance, artwork rights, manifest authorization, broad template parity or formal requirement closure.
