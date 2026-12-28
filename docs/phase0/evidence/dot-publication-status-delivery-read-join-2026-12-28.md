# Local App/Delivery read join — 2026-12-28

Base 87c60559cf1bac942759416228bfd9cdb1c2cd35. Exact reservation #111 comment 8156512505; 117/117 open PR inventories checked, both new paths clear. REQ051/053 remain blocked, formal acceptance open. Current reader source d5a71598e5d62f7ac5daf9c42bdd53e5f52f0a00; delivery source a88a57f2c60ea1be53645a09cfa1788e64caf425, both unchanged.

Distinct integration proof staged: independently seeded local Miniflare D1 and identical R2 frozen object in two fixture states. Existing App status reader is called directly in Node with actual local D1 SELECT/R2 head bindings; existing Delivery Worker executes separately in local workerd with only R2. No new App route, publisher, recovery or authority. Positive confirmed owner path and exact signed-out bytes; negative unrelated owner denied before storage, same-generation recovery-history-missing owner status rejected while signed-out bytes remain unchanged. Full D1 row snapshots, R2 metadata/ETag/bytes and fixture key list compared before/after. Both fixture instances seed before reads; no actual publication or account.

Author local Node24.24 syntax check passed. Miniflare is absent in this environment (ERR_MODULE_NOT_FOUND), so native fixture **NOT RUN** here; not counted as a pass. Independent exact native runner requested: `node --test --test-concurrency=1 tests/publication-status-delivery-read-join.workerd.test.mjs` with pinned project Miniflare installed. A skip is not execution evidence. No real/public/hosted route or account, data, rights, media, cache, DNS/TLS, provider, payment or deployment changes; existing source and prior tests untouched.

This narrowly joins previously separate local owner-status and Delivery-read evidence; not a new publication action or formal acceptance.
