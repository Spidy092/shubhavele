# Static catalogue origin for the approved final host

This is a **build selector**, not a domain change or deployment. It does not activate authentication, payments, a tag provider, a Worker binding or an owner-pilot account.

| Build | Command | Catalogue metadata |
| --- | --- | --- |
| Existing apex (default) | `npm run build` with the selector unset | `https://shubhavele.life/` |
| Explicit apex | `SHUBHAVELE_PAGES_SITE_TARGET=apex npm run build` | same apex origin |
| Approved final Pages build | `SHUBHAVELE_PAGES_SITE_TARGET=live npm run build` | `https://live.shubhavele.life/` |

In a Cloudflare Pages project the variable belongs in the **build environment** of the authorized target. Do not distribute an apex artifact to the live host or use arbitrary host strings/preview values. The selector is an allowlist, not a URL input. Unsupported/empty values error out. The site's Open Graph and canonical URLs are generated at build time, not inferred from the HTTP host or a visitor's query. Build a separate fresh artifact for each supported target.

Page head and sitemap use Astro's configured site; a missing origin fails the build instead of outputting the old temporary workspace hostname. The robots endpoint outputs the same existing allow policy, plus the sitemap on the selected origin; previously its absolute URL pointed to a temporary host. Sitemap path inventory is unchanged: no user-specific invite, payment, customer record, Studio preview, or authentication URL is added. `robots.txt` is not an access-control mechanism. No changes to API/auth redirect origins, a guest hostname, private content metadata, sovereign region, DNS records or the reservation of an alias.

## Independent verification

- `node --test tests/public-site-target.test.mjs`: safe defaults/allowed values and rejection of unsupported origins.
- After a clean build, `python3 tests/check_public_build_origin.py dist live` (or `apex`) parses actual generated HTML and XML plus robots. It checks every sitemap URL points to a generated local page with exactly matching canonical and Open Graph URLs, same-origin social images, site identity graph, and no private route in the sitemap.
- `SHUBHAVELE_QA_STATIC_DIST=dist SHUBHAVELE_QA_SITE_TARGET=live node --test tests/public-site-target.browser.mjs`: real Chromium over loopback reads the actual generated page head for the homepage, Naadu demo and Save the Date index. A synthetic query must not enter canonical or Open Graph URLs. Uses no external network. If needed, specify a local Chromium executable with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.
- Do not enable the final host solely because these tests pass: release still requires the correct DNS/Pages association, public approved legal and contact content, independent Google authentication test and all separate product prerequisites. A live HTTP 200 is not evidence of the source revision serving the fixed build.

Official sources checked 2026-12-23: [Astro site config](https://docs.astro.build/en/reference/configuration-reference/#site), [Astro static endpoints](https://docs.astro.build/en/guides/endpoints/#static-file-endpoints), [Cloudflare Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/). No new hosted service, paid tier or build dependency.

## Local evidence at review revision 24de00928771847bd5504454bfbbd4354998f178

Tree reconciliation: canonical-related files, all existing catalogue sources and the two application helper imports are unchanged from f43b9790. The newly added isolated formal-invitation module was included in the local source inventory. Source blobs were checked against GitHub object IDs. No historical deployment, editor, private invitations, suite of guest releases, or production interactions are inferred from this result.

- Production-mode Astro build (7.4.13), selector unset: **42 pages built**. Offline audit parsed **39/39** discoverable sitemap pages plus robots.
- Production-mode Astro build with selector live: **42 pages built**. Offline audit parsed **39/39** discoverable sitemap pages plus robots; old apex and temporary workspace host are not used in those metadata fields.
- Real Chromium at 390px, scripts disabled: both targets passed across home, Naadu and Save the Date, including a synthetic campaign query; directly checked the live DOM. Only the documents were requested; visual assets, external previews, CDN cache and physical handsets were not tested here.
- Two selector tests passed. Unapproved studio-pilot build failed before generating an output directory. Running live preflight against the apex artifact failed as intended.
- Astro check reported zero errors and warnings (40 hints when scanning both additional output directories). No existing editorial, pricing, guest-data, payer or provider decisions changed. CI, production DNS and final-host deployed metadata were not changed or verified by this patch.

## Cloudflare Git-integrated build recognition

The normal Cloudflare Pages build can select the final catalogue without editing a dashboard variable. The selection is based only on build environment from the hosting service. Visitor host headers, URLs and client identifiers are never consulted. This mechanism grants no application privileges and makes no network request.

- Explicit `SHUBHAVELE_PAGES_SITE_TARGET=apex|live` wins. An explicit invalid value aborts. Offline default remains apex, including the original internal research article. No Pages build includes internal research, even an explicit apex build.
- With no explicit target, require `CF_PAGES=1`, a nonempty exact branch name, and `CF_PAGES_URL` equal to HTTPS `shubhavele.pages.dev` or one valid DNS label immediately under `.shubhavele.pages.dev` (optional root slash only). Only exact `main` on that project selects `live`; a recognized non-main branch builds apex metadata with research excluded and a real 404. A suffix lookalike, custom URL, HTTP, user credentials, port, query, fragment, extra path, malformed DNS label or unknown Pages context does not infer a live deployment. Unrecognized Pages builds without an explicit target stop before artifact creation. Local builds do not become Cloudflare builds just because Git reports branch main.
- Both custom domains on this **single** Pages project will serve that production artifact; this is not distinct HTML or canonical URLs per hostname. No historical Pages preview is removed. Treat historic preview links as potentially public. If the provider later changes its deployment URL shape, use the explicit approved build variable rather than weakening matching.
- One function drives the actual Astro site origin plus which page the router injects, which link the homepage shows and which entries reach the sitemap. This changes no authentication, tracking, API keys, payments or cloud resources.

Source checked 2026-12-23: [Cloudflare Pages build variables](https://developers.cloudflare.com/pages/configuration/build-configuration/#environment-variables) documents CF_PAGES, CF_PAGES_BRANCH and CF_PAGES_URL. [Cloudflare Pages preview deployments](https://developers.cloudflare.com/pages/configuration/preview-deployments/) documents project hostnames, unique hash deployment URLs, branch aliases and the fact previews are public by default. The narrow allowlist does not claim every deployment URL will fit. The project and production branch are separately pinned, not inferred from generic provider docs.

Local disposable build evidence: six selector regressions passed. Simulated exact-project main, exact-project review and ordinary offline builds produced 41, 41 and 42 catalogue pages respectively. Final and preview artifacts had 38 sitemap entries and an explicit 404, offline apex had 39 entries with original research. Actual local Cloudflare asset GET/HEAD tests distinguished 404 vs 200, and the production-target static crawl found zero missing paths among 313 static resource and 81 internal navigation paths. This is not verification of the live Cloudflare environment, public DNS, publication or any external provider.
