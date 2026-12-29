# Local Phase-2 platform-subdomain R2 guest-reader rehearsal — 29 Dec 2026

Controller-directed isolated scope, exact reservation #111 comment 8182702823. Base `426916f93c1f564fb6956a0d22b290bb66c08f67`; all 77 active PR file inventories checked before reservation, no overlap on these three new files. Existing delivery `workers/delivery/index.mjs` blob `5b157d0d27932e8c76526d709330e6dba495c441` and Dev-only Wrangler config untouched. Held #329 D1/observer alias-delivery candidate and #103/#109 external-domain D1 resolver are separate. This rehearsal adds no D1 ledger, authenticated operation, production import, route, billing, provider, or deployment.

## Exact separate projection contract

The adjacent authoritative reservation lane emits only private reserved/retired metadata and is **not** a public grant. A future independently reviewed producer must establish current paid/sponsored eligibility, public visibility and immutable publication/access revision, then materialize this separate projection. A dedicated R2 binding `SUBDOMAIN_MAPPINGS` must never expose private customer metadata or credentials; canonical `PUBLISHED_HTML` remains separate. No publisher implemented here.

For explicit synthetic base `invites.fixture.test`, one lowercase label only, no deeper/reserved/IDN/IP/production hostname, root path only. URL origin and any supplied Host header agree; arbitrary paths or identity/API access never resolve. Query is ignored, not forwarded. This fixture uses only HTTPS Requests and strict development + local-dev + named test gate. Hostname raw normalization by Fetch is not a claim of production routing enforcement.

For each exact hostname, the proposed R2 namespace is `subdomain-routes/<hostname>/`:
- `binding.json`: canonical JSON shape/order `{schema:1,hostname,bindingId,publicId}`, immutable, no reassignment. Binding ID is original lowercase v4 UUID; publicId is existing opaque 16–96 ASCII identifier.
- `versions/<mappingVersion>.json`: canonical JSON shape/order `{schema:1,hostname,bindingId,publicId,mappingVersion,state:"active",publicationGeneration,accessMode:"public",accessRevision,expiresAt}`. Immutable version records, safe positive integer revisions, explicit future finite epoch-ms expiry. `current.json` must exactly match this version. All are bounded JSON with exact MIME, no extra/private fields. Reserved, suspended, retired, controlled, malformed, missing or expired state never falls back to old version.
- Current live artifact is existing key `live/<publicId>/index.html`. In this synthetic fixture only, explicit `kind:"live"`, exact publicId, generation, accessMode:"public", accessRevision and finite expiresAt match the mapping, plus HTML MIME. Existing live production objects without explicit public-access metadata fail closed; no access inferred from a legacy live marker. The existing delivery worker's restrictive CSP is retained in this local response; no cookies, redirects, ETag/304 or cached alias HTML.

Reader only uses R2 GET/HEAD. It reobserves anchor/version/current/live and current again, including final clock and live ETag; observed mutation/mismatch, transient failure or expiration returns generic no-store 404/503. HEAD is bodyless, nonread methods denied, no disclosure of private target on failure. No D1, network provider, auth, payment, or application dependencies in guest reader. No strong assertion of atomicity across independent stores or post-last-read revocation. A trusted producer must ensure immutable anchor/version and monotonic conditional current writes with nonreuse; no automatic restore/ABA/reassignment or cross-store transaction is proven. Guest caching/revocation, controlled pages/media, expiry policy, real entitlements, real wildcard DNS and route isolation remain held. The canonical existing opaque path/owner workflow is not changed.

Current official references checked: [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/) documents get/head/body/metadata and conditional writes; [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/) explains individual object operation consistency. Neither establishes multi-object transactional behavior or actual provider readiness.

## Verification
`node --check` on local source and test passed (Node 24.24.0). Independent native runner must execute `node --test tests/platform-subdomain-r2-guest-reader.workerd.test.mjs` with existing lock's Miniflare. Five focused tests use actual disposable R2 bindings only, synthetic records and requests:
1. Two hosts get exact own bytes, GET/HEAD, query/conditional input, no cached ETag or D1, no mutation.
2. Default-off/protected or invalid host/path/method denial before any lookup; unknown reads anchor only.
3. Reservation/retirement/suspension/controlled/expired/malformed/missing history/attempted reassignment cannot select bytes; other host unaffected.
4. Wrong current live generation/identity/mode/access/expiry, missing or storage outage denied, no fallback.
5. Mid-read anchor/history/current/live change and final expiry denied; subsequent exact coherent same-binding version can read; another host unchanged.

Native author runtime unavailable (no local Miniflare installation); native result pending independent execution. No fabricated pass, actual customer invitation, live access, real mapping, DNS, payment, provider or deployment. No formal requirement/acceptance claim.
