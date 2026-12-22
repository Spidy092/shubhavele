# AT-A04: Classic Ivory local visibility and publication slice

2026-12-22 UTC. Tested exact review commit [da922a0f77961b1d468f60a122c8c3074313f2a0](https://github.com/Spidy092/shubhavele/commit/da922a0f77961b1d468f60a122c8c3074313f2a0). This is evidence for one local supported renderer, **not a formal Passed decision for AT-A04** or a launch recommendation. The register remains a separate scope and was not edited.

## Environment and procedure

- Matched 501 source files (application, delivery, shared renderer, Pages source and assets/settings) against GitHub blob IDs. Astro built 42 pages; delivered editor JS matched source bytes. Verified app JS `2d0c5334`, shell `7e881978`, application Worker `42e94c9c`, delivery Worker `a88a57f2`.
- 390×844 headless Chromium (reduced motion), compiled customer UI, native local Workerd/D1/R2, and separate signed-out Delivery Worker. Test explicitly uses a synthetic identity adapter, not an actual sign-in. A disposable D1 seed gave only this fixture one paid entitlement pinned to saved hidden v3. No Cashfree calls, charge, credential, email, carrier, Cloudflare deployment or production data. All outgoing calls denied; no outgoing attempts recorded.
- UI: created a visible text control and optional gallery; populated gallery heading/text, uploaded one 69-byte synthetic PNG through the actual Worker, entered alt text, and saved v2. Toggled Show this section off and saved v3. Opened the exact owner-only preview, then used the app Publish action and native publication worker. Turned the same section on and saved v4, verified guests still saw prior revision, then deliberately republished. Re-hid the same section at v5 and republished again for the retained-asset limitation. No browser navigation/back/reload recovery assertion; reopened the synthetic owner document only to refresh the initial fixture entitlement.

## Observed

| Check | Result |
| --- | --- |
| Hidden values kept | v3 preserved exact section ID, title, text, image reference and alt; only visibility changed. Earlier visible text control kept its content. Owner private file stayed byte-identical with private/no-store response; signed-out private-file access denied. Original D1 snapshot remained unchanged after later work. |
| First signed-out guest delivery, generation 1 | Same synthetic invitation serves the control text, but no optional gallery heading, body, alt, section ID, private image URL or image reference. There are zero copies in the public asset bucket. No hidden content in guest HTML or live metadata. |
| Show in draft only | v4 restored the complete original section object. Signed-out HTML and ETag remained exactly generation 1 until the author republished. |
| Explicit republish, generation 2 | Same guest URL. Original heading, body, alt, accessible section heading ID and displayed PNG returned; image bytes exactly match the private original. Exactly one immutable public asset copy. |
| Hide again and republish, generation 3 | Same guest URL. No referenced section or PNG in the newer guest markup and no additional guest fetch for it. The earlier public asset object remains in local R2 with unchanged bytes; hiding is not revocation of an already released asset. Exact existing editor copy: “Hide a section to keep its content. Delete it to remove it from your draft. Duplicated sections start hidden.” The copy does not claim to remove screenshots, third-party caches or copies/public URLs already shared; it also does not explicitly explain that limitation. |
| Navigation scope | Classic Ivory generated no per-section guest navigation in hidden **or** shown output. Hidden section and its heading ID were absent; heading ID returned when shown. This does not prove hide/show behavior for a renderer with generated optional-section navigation. |

No hosted same-link/CDN/cache behavior, screenshot revocation, real account, real mobile device, or other template was tested. The formerly shared public-asset check is a direct isolated R2 storage assertion, not an external URL test or cache purge. No new product changes were made.

## Reproduction and evidence

- Isolated compile: `ASTRO_TELEMETRY_DISABLED=1 node_modules/.bin/astro build`; `cmp public/app/studio.js dist/app/studio.js`. Node syntax check: `node --check tests/at-a04-hidden-gallery-native.probe.mjs`.
- Run `TMPDIR="$PWD/browser-tmp" NODE_ENV=test CLOUDFLARE_CF_FETCH_ENABLED=false PLAYWRIGHT_CHROMIUM_EXECUTABLE=<local-chromium> node --test tests/at-a04-hidden-gallery-native.probe.mjs` against the compiled isolated checkout, using the local project dependency set. Final run: 1 passed, 0 failed, 0 skipped, 18.03 seconds. Earlier local-only fixture assertion expected a relative link where the browser intentionally emits an absolute same-origin URL; corrected the assertion to compare exact resolved URL, no product change.
- Fixture SHA-256: `96ae1e85d8e0d32bb29d3ffebe4054a1216d1a1959b359b42b14486d8abe6562`.
- See [scenario expectation](https://github.com/Spidy092/shubhavele/blob/da922a0f77961b1d468f60a122c8c3074313f2a0/docs/phase0/registers/scenarios.csv#L5), [section renderer](https://github.com/Spidy092/shubhavele/blob/da922a0f77961b1d468f60a122c8c3074313f2a0/workers/shared/invitations.mjs#L282-L304), [publication media filter](https://github.com/Spidy092/shubhavele/blob/da922a0f77961b1d468f60a122c8c3074313f2a0/workers/application/index.mjs#L217-L243), and [editor section guidance](https://github.com/Spidy092/shubhavele/blob/da922a0f77961b1d468f60a122c8c3074313f2a0/src/pages/app/index.astro#L197-L204).
