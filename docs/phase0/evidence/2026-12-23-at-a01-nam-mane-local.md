# AT-A01: Nam Mane housewarming, bounded local slice

2026-12-22 UTC. Exact baseline [426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582](https://github.com/Spidy092/shubhavele/commit/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582), verified 501 source/asset blobs. This is one supported local housewarming template, not all-category/template acceptance or hosting approval. No formal register edit; the candidate was validated locally before integration.

## Verified scoped issue and change

The authored template API returned `category: housewarming`, while the owner edited Nam Mane under only “Nam Mane” and the generic question “Who are we celebrating?”. The catalogue and existing public demo already identify Housewarming, and the supplied demo describes those names as hosts. An exact baseline browser run passed the functional path but failed the recorded category-wording expectations. The scoped candidate renders “Nam Mane · Housewarming” and associates “Housewarming host names (optional)” with the existing optional `celebrants` input when the authoritative category is housewarming. The input, validation, draft fields, guest renderer, frozen versions and category eligibility do not change. Creating Naadu from the same owner session restores its original “Naadu” and “Who are we celebrating?” labels.

This implements only category context/copy under [REQ-008](https://github.com/Spidy092/shubhavele/blob/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582/docs/phase0/tickets/REQ-008.md) and [AT-A01](https://github.com/Spidy092/shubhavele/blob/426b4e6abdb5f2fa3ed4ccd4bcc14e2742172582/docs/phase0/registers/scenarios.csv#L2), not additional optional-role or ceremony schema, D07 RSVP changes, or durable wishes.

## Actual-browser native evidence

- Compiled 390px Chromium owner and signed-out contexts connected only to disposable Workerd, D1, R2 and an independent Delivery Worker. A synthetic identity and paid entitlement were fixture seeds; no real sign-in, guest data, payment, email, provider or hosted requests.
- Catalogue Housewarming filter showed Nam Mane and its demo link; no new guest-first authoring link was assumed. Demo contains no wedding attendance controls. A synthetic House Blessings message received the existing “demo only” status, cleared on reload and sent no write. The authored/public invitation has no forms for RSVP, meals, attendance or guest wishes. The optional owner-to-guest note tested is not guest wish submission.
- Actual owner Create→show→hide at v2/v3→reopen preserved the hidden note’s title/body and the chosen category/host wording. No required bride/groom fields; date/venue and Event details remained available. The first signed-out publication omitted the hidden note. Re-enabling it at v4 and explicitly republishing restored it without changing the guest URL. The published view remained free of demo names and demo wish markup.
- Candidate exact native probe: 1/1 passed (9.77 seconds); baseline full functional path 1/1 passed before changing the label expectation, then 1/1 RED failed only on the two exact wording assertions. Astro built 42 pages; candidate emitted JS byte-identical to its source. Browser/publish findings are local, not a physical device, all-template verification, approval to publish, or authorization to enable RSVP/wishes.

## Run

`ASTRO_TELEMETRY_DISABLED=1 node_modules/.bin/astro build`, `cmp public/app/studio.js dist/app/studio.js`, `node --check public/app/studio.js`, `git diff --cached --check`.

`TMPDIR="$PWD/browser-tmp" NODE_ENV=test CLOUDFLARE_CF_FETCH_ENABLED=false PLAYWRIGHT_CHROMIUM_EXECUTABLE=<local-chromium> node --test tests/at-a01-nam-mane-native.probe.mjs`.

The Product patch contains only the scoped JS/app label updates and the native probe. No Worker, schema, renderer, frozen pin, role/auth, price/payment or delivery changes.
