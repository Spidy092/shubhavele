# Approved logo integration and validation

Verified 2026-11-30. The supplied README.md and CODEX-PROMPT.md were read as asset documentation for the founder’s direct integration request. The copies attached separately were byte-for-byte identical to the package copies.

- All supplied files were copied unchanged to [public/brand](../../../public/brand/). The original PNG remains in the package directory. The live site does not refer to the historical Open Threshold or to the supplied trace approximations.
- The shared [logo component](../../../src/components/BrandLogo.astro) uses the full transparent WebP on the homepage header and footer and on wide invitation layouts. Narrow invitation headers use the supplied symbol. The light House Lights backing is a flat existing surface color outside the artwork.
- The shared [document layout](../../../src/layouts/Base.astro) links the ICO, four PNG favicon sizes, Apple touch icon and [manifest](../../../public/site.webmanifest). The latter references the supplied 192px and 512px images with purpose any. No standalone or offline behavior was added.
- No login or checkout route exists in the current build. The approved mark replaces all five pages’ navigational brand placements.

## Actual browser screenshots

| Surface | Desktop | Mobile |
|---|---|---|
| Homepage | [1440px](homepage-1440.jpg) | [390px](homepage-390.jpg) |
| Invitation | [1440px](invitation-1440.jpg) | [390px](invitation-390.jpg) |
| Homepage footer | [1440px](homepage-footer-1440.jpg) | [390px](homepage-footer-390.jpg) |
| Invitation footer | [1440px](invitation-footer-1440.jpg) | [390px](invitation-footer-390.jpg) |

[Browser capture measurements and network results](captures.json) · [Favicon artwork at declared display sizes](favicon-sizes.png). The 16px asset reads as an envelope silhouette and loses fine ornament at its native display size. The desktop and mobile captures showed no visible matte artifacts, stretching, clip or overlap. The full wordmark’s gold detail is finer at 88px, and the flat light backing remains visually distinct on the dark hero. An independent reviewer validated the observed dimensions and reported no blocking issue.

## Executed checks

`npm run check` had zero errors, warnings or hints. `npm run build` succeeded. The two Chromium Playwright specs passed all 12 tests. The branding test visited five routes at five widths from 320px to 1440px, checked both logo references, intrinsic versus rendered ratio, navigation spacing, asset response status and zero horizontal overflow. Other tests verified accessible invitation paths, varied viewport sizes, and zero WCAG A/AA-tagged axe violations in the tested states. The Apple icon and manifest were verified through the actual page metadata and network responses in Chromium.


## House Lights audit and lab evidence

[Final four-width screenshots and measurements](../house-lights/captures.json) · [Impeccable and lab results](lab-samples.json). The source scan returned no findings. Emitted HTML flagged the full-bleed section inset, a type check that reported unstyled heading sizes, and the pearl background. The browser scans found the pearl-background heuristic at each width. The background and full-bleed stage are decisions in the approved House Lights direction and the screenshot confirms the intended hierarchy. No detector rule was disabled.

Cold Chromium loopback samples measured LCP 228/360/1072/1092 ms at 1440/768/390/360, respectively. Mobile had 150 ms simulated latency, 1.6 Mbps download and 4× CPU throttle. These are single local samples. No field or INP result is available. No remote CI was configured in this checkout. The reproducible Playwright and static checks were run locally.
