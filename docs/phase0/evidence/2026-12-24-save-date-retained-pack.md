# Retained Save-the-Date asset pack v1 (2026-12-24 UTC)

Source-only deployment preparation for the **seven existing** original design candidates (exact corrected private lifecycle merged PR63; normal app integration PR69 independent review pending). No Cloudflare access, R2 writes, billable service, production variable, route, publication or payment enabled.

The renderer already pins exact content SHA-256 for every original illustration and font. This tool prepares the exact immutable byte pack from the reviewed PR51 Astro build artifact, never from a mutable web URL. It validates every file and existing font licence before it writes anything, refuses any preexisting output directory (including an empty one), writes exact content-addressed objects and a deterministic manifest. It has no network or upload function. A future authorized operator can verify existing R2 objects against the same manifest before adding missing ones, never overwrite a differing retained object and never activate the owner-evaluation manifest until the pack, schema, rights and release checks are independently approved.

## Provenance and actual package

- SourceRef: `649889157acaca3c871dce74c4b4525ba97fd2b0` (original seven source design scenes from PR51, frozen proposed schema/template/renderer 1). Data is verified against the exact merged PR63 renderer's built content-addressed references. Existing art source files are seven WebP from that reviewed source artifact. This is byte provenance, **not an assertion of final commercial artwork/cultural rights or visual launch approval**.
- Exact prepared local package: **21 objects, 1,102,830 bytes**; seven existing art plates, fourteen existing font files (including WOFF fallback). Three existing Fontsource family versions 5.3.0, OFL-1.1 licence texts inspected, SHA-256 pinned in manifest: Cormorant Garamond, DM Sans and Noto Sans Kannada. The pack includes actual complete font licence files. No new dependence, no external download.
- [Exact deterministic manifest and source paths](save-date-retained-pack-v1-manifest.json); complete package manifest SHA-256 `914b334648511e3d597576e348d023d2e572e891c5e3fd1c56a0bc48ec3e31aa`. All objects retain their exact bytes, MIME and content-addressed key under `save-date-assets/v1/<sha256>`. No account, session, payment or customer media included.
- Local verification command (dry-run by default, `--out` only creates a new local directory):
```sh
node tools/save-date-retained-pack.mjs \
  --dist /path/to/exact-reviewed-source-dist \
  --license-root /path/to/installed-node_modules
# Add --out /path/to/new-local-pack to prepare byte pack and licences.
SAVE_DATE_SOURCE_DIST=/path/to/exact-reviewed-source-dist \
SAVE_DATE_LICENSE_ROOT=/path/to/installed-node_modules \
node --test tests/save-date-retained-pack.test.mjs
```
Actual author native test **2/2 passed, 0 skips/failures, 0.33s**: exact deterministic repeat manifest, 21 SHA-256/object sizes confirmed after writing, three full licence hashes, refusal to overwrite existing local pack, missing/tampered one-byte source rejects before creating any output. Actual package generated and byte count + manifest hash checked. No live upload.

## Release dependency remains

Actual deployment still requires explicit owner evaluation authorization, the approved exact manifest and real verified account, optional private D1 schema, current Cloudflare environment/permission and storage/quota check, independently approved retained assets/rights, native release verification and controlled owner-only activation. The source pack is ready for those authorized operations but does not perform or imply them. Public customer use, sharing, payment/entitlement and publishing remain separate.


## Independent integrity review correction

Independent review verified the original actual licence texts but reproduced a synthetic truncated file containing just the OFL title. The pack verifier now pins each complete reviewed existing licence SHA-256 (exact three values in the unchanged manifest), not just an OFL label or metadata. Added negative fixtures with identical package metadata/version and either title-only content or a one-byte-modified complete licence. Both are rejected before the destination is created. Final author native **3/3 passed, 0 skips, 0.51s** and corrected dry-run manifest is byte-identical to the original exact package manifest (same SHA-256 914b334648511e3d597576e348d023d2e572e891c5e3fd1c56a0bc48ec3e31aa). Original prepared pack bytes unchanged; no live upload or rights activation.
