# Printable customer lifecycle — private source candidate (2026-12-24 UTC)

## Scope and provenance

Stacked on exactly PR57 `8fc1aae52570e32f03096e6380a16a54ccf86330` (all ten original stationery concepts; art review and rights/launch manifest pending). Current main inspected `4f02167de1bbbe4f44fac69d4490b450db8335d9`; the actual auth sources/migration match both exact preimages:
- auth.mjs `f67b22e64775b347aa7fc4fb5554cc4b5be92787`
- auth-email.mjs `df4de7f70c917d0cad62e784fb7d85d6542762ad`
- auth-security.mjs `69d5369111cc6fbe22873cb3b8134f8c7f92dbf0`
- operator-native-assurance.mjs `29778a89ddb2dc9f2f873a65621bbe6fd3c67041`
- 0001_auth.sql `66e890ff37920d5bd7b39fcd6166159d689cfc0a`

Pinned exact art/renderer/export source git blobs are executable assertions (catalogue `1ab35952...`, renderer `a0c83895...`, exporter `1a400692...`). No prior artwork, rendering algorithm, geometry or export code modified. A future design/renderer change requires separately versioned artifacts and migration/compatibility testing; do not edit a v1 pin in place. Fonts tested were the PR57 same local OFL files. SHA-256: Cormorant `d80df8ff5aecd299a61549f9e29ab1ed0b9b05f4ea71d50fe978e07d5240b235`, DM Sans `9fea608a947e67020c33cad9a6fe3d60c54119dfb8cff87768a8117a15ed7543`, Noto Kannada `34bf66abc80e683d140f2109f703a546662f932a285ee4ef69cf4462e6df34dd`. PR57's first-party stationer research and geometry evidence apply to its unchanged artwork.

## Actual executable flow and route seam

- `src/printable/private-contract.mjs` creates ten namespaced `printable:<id>` catalogue candidates, each exact v1 design/renderer/schema/sourceRef. These are not public catalogue IDs, invitations/shares or approved commercial versions.
- Optional `workers/application/printable/private-drafts.mjs` claims only exclusive `/api/printable/` namespace and returns null elsewhere. Requires `PRINTABLE_PRIVATE_DRAFTS=true`, development + AUTH_LOCAL_DEV true, actual localhost origin, DB and existing normal auth. Production/staging cannot enable this source. No shared worker router, payment, schema, deployment or public Pages route modified.
- Apply optional `workers/application/optional-migrations/printable-private/0001.sql` ONLY to isolated synthetic D1 after auth 0001. It creates append-only version rows, owner FK, local claim UUID and current draft version CAS. Version 1 claim is idempotent only for same exact content; changed retry returns conflict. Concurrent edits cannot overwrite another version. Changes retain previous exact records and old version GET is owner-only. Current route lists up to 100 latest draft rows (technical page bound, no customer-plan quota or retention assumed).
- GET capabilities offers candidate list, private authenticated account identity if verified and `exportAvailable:false`; POST drafts/claim includes expected account ID, local draft UUID and content; GET drafts/list (actual GET `/api/printable/drafts`), GET draft/id, PUT draft/id with expected owner and current version, GET draft/id/versions/n. All private data scope uses existing signed Better Auth cookie, actual verified email and native session ID; every data read and write has statement-time D1 expiry and ownership condition. Both TEXT ISO and numeric timestamps are checked. Same origin, JSON streaming <=8192 bytes, no-store/noindex/referrer controls, no CORS, no external identity fallback.
- The existing atelier gains an optional private client; original review mode unchanged. `design/review/printable-private/index.html` is a source-only isolated harness using the real card/editor UI and account APIs. It starts with fictional/local free preview; existing account sign-in opens `/app/` in a new tab, preserves the preview in memory, then explicit check-account/save. No copied credential UI. Recovery is explicit, not automatic cross-account hydration. Account switch clears previous private card and list; save conflict preserves current edits; account readback uses server-owned ID, version and exact contract. Private mode does not write localStorage, trigger downloads, create publication or route to checkout. Account portrait save currently **blocked** until scoped validated media and quota/retention are integrated; it is not silently dropped. No image is sent to server.
- ₹199 displayed as draft proposed price, checkout/entitlement unavailable. No purchase or price authority; the initial proposal is known from approved owner direction. The gated app has no paid-export endpoint or download controls. Browser-rendered preview is viewable artwork (not a DRM guarantee); before actual launch, ensure paid export server entitlement and pinned output proof, rights/lab claims, authorized storage and content delivery are independently approved. Review harness and its local raw export feature must not be published.

## Reproducible native evidence

From repository root with installed pinned project dependencies, local Chromium and Miniflare:
```
PRINTABLE_BROWSER_DEPENDENCIES=<installed-project> STUDIO_CHROMIUM_PATH=<local-chromium> node --test tests/printable-private.workerd.test.mjs
```
Final exact lifecycle suite: 7/7 passed, zero skipped/failed, 17.66 s. Test uses actual Better Auth password sessions and native Workerd D1; native statement interception asserts it really reaches write and deletes/expires session before actual D1 statement. Browser test uses real account sign-in against the native fixture server, real SVG Kannada previews and five viewport checks, verifies anonymous card persists in same tab, account saves/restore/edit/version 2, no cross-account list, no existing device draft leakage, zero downloads/external requests/page errors, scoped axe. Test fixtures use fictional values only. No SMTP/provider calls, actual OAuth, live billing or external publishing.

Original PR57 browser regression: 2/2 passed, zero skipped/failed, 12.18 s, before final private-only control styling. Original PR57 browser regression rerun from equivalent checkout with same exact new optional integration; it still exports all ten actual local proofs in **design review only**, tests prior Kannada, actual PNG/PDF/JPG and geometry. Not a public entitlement demonstration.

## Release work still open

Independent art and language/rights acceptance, real normal app registry/dashboard and route/asset integration, account sign-in return UX and hosted browser verification, portrait media ownership+quota/recovery/retention, D1 lifecycle and self-service deletion/retention choice, production cache/access and load review, actual version-pinned payment/order/entitlement, full-res export delivery and legal/printer terms, Cashfree and hardware prerequisites. This optional candidate demonstrates the save/recovery integration dependency, not a released product or acceptance of an entire backlog requirement. No deployment, migration, customer messages or production writes performed.
