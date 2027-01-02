# Customer workspace static module artifact contract

**Scope:** only the already existing `/app/studio.js` Customer entry module. The source remains `public/app/studio.js` and the stable public URL, ordinary HTML, native Worker, optional module endpoints, data, authorization, publication and guest-delivery behavior are unchanged. Other Customer, Admin, Studio, and guest assets are not packaged by this integration. This is a static build contract, not a release or deployment.

## Why the build output changes

The public folder's JavaScript is otherwise copied untouched by Astro. The existing Customer entry is an inline external module (not Vite-bundled), and its exact relative static/dynamic imports and mixed-cache compatibility are deliberate. The integration uses the pinned existing esbuild 0.28.2 in a single-file ESM transform *after* Astro's raw public copy, with names preserved, whitespace/identifier minification only, no syntax lowering/bundling/property mangling/tree shaking, and inline legal comments. See [Astro integration hook reference](https://docs.astro.build/en/reference/integrations-reference/#astrobuilddone) for the output directory hook.

The integration requires the raw copied module to match current source exactly before transforming; validates the UTF-8 input, literal import/export graph, output reduction, absence of warnings and source map reference; then atomically replaces only the regular compiled module within the actual output directory. It never overwrites source or follows a served-file symlink. Failure aborts the build; it is not a silent fallback. The build emits the source and served bytes/SHA-256 and compiler versions.

## Previous verification vs current verification

Before this change, historical exact-build evidence (including Dec 23 Nam Mane and Classic Ivory, Dec 25 create-intent, Customer dashboard lifecycle, and publication uncertainty) used `cmp public/app/studio.js dist/app/studio.js`. Those evidence files describe their own builds and are not rewritten. For **new builds** the equality assertion is replaced by deterministic re-transform and exact served-byte comparison. Raw source Git/blob and SHA pins are still separate from transformed served SHA.

Both `npm run build` and direct `./node_modules/.bin/astro build` run the same integration. The standard read-only verification command, after either build:

```sh
node --input-type=module -e 'import {resolve} from "node:path"; import {pathToFileURL} from "node:url"; import {verifyCustomerWorkspaceArtifact} from "./src/lib/customer-workspace-static-build.mjs"; console.log(await verifyCustomerWorkspaceArtifact(pathToFileURL(resolve(process.argv[1]))));' dist
```

For the existing Customer staging target, use the actual configured `.customer-staging-dist` argument after its ordinary local build. Do not overlay raw source into the served file in a verifier and describe that as a packaged build. A deliberate raw-artifact control is labeled separately, without changing product source.

## Evidence for exact current source

Independent output-only verifier #1196 (never merged), GitHub run 53274647803/job 164983123902, used source Git blob `17c5d6a92eadff31db48bc54239494b619e5387b`, SHA-256 `70415cf1fff3f23f4b9316fb17d96351ad1bb685926e6b5f1548509090876ff3`, 277,597 bytes. Output 172,782 bytes, SHA-256 `46f0f571ef9b9b38a125b8001d2a082e835b6c091926a2bc0de4260141b8c1bf`, identical on ordinary and explicit local compiled artifacts. Difference 104,815 bytes (37.8%). The exact compiled transformed native ordinary cards/cold lifecycle (2/2) and local mixed-cache/alias/calendar/paid-copy (4/4) passed in that verifier, not yet on this integration hook.

Same actual native synthetic fixture, ten fresh samples per artifact, approved D23 mobile engineering profile: median LCP 5,264→4,744 ms, worst 5,336→4,780 ms, CLS unchanged 0.433912 (median), event timing proxy median 24 ms unchanged. Desktop median LCP 400→392 ms (unthrottled control). Mobile targets 2,500 ms and CLS 0.1 remain **unmet**. These are local lab observations, not hosted compression, physical-device, field INP, formal F06 acceptance or production readiness claims. The changed packaging must independently reproduce the exact observed served bytes and ordinary build behavior; later reviewed source revisions get new evidence.

## Release boundary

Run the exact current native functional tests on the produced artifact and verify ordinary/direct build and configured output path. No payment, provider, database, public URL, guest-delivery change or deployment is part of this change. Keep any release operation under the existing separate release owner's control.
