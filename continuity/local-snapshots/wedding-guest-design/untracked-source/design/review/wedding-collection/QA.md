# Wedding collection verification

Verified locally on 2026-12-01. The programme extends the approved House Lights homepage, and the invitations follow the existing Mysuru Royal structure. The independent review checked the cover composition, image crops, hierarchy, and controls on mobile and desktop. Follow-up changes aligned Petal Post’s motion layer to the photographed seal, consolidated the two routes to details after opening, and widened the mobile Silk & Kolam artwork crop. The revised covers were captured again.

- [Desktop collection](collection-1440.jpg) and [mobile collection](collection-390.jpg).
- Lotus Lights at [1440px](lotus-lights-1440.jpg), [768px](lotus-lights-768.jpg), [390px](lotus-lights-390.jpg), [360px](lotus-lights-360.jpg), and [320px](lotus-lights-320.jpg).
- [Petal Post](petal-post-390.jpg), [Mallige Morning](mallige-morning-390.jpg), [the Three.js blessing](lotus-blessing-390.jpg), and [the live editor](live-editor-390.jpg).
- TypeScript completed with no diagnostics. Astro built ten local routes. Chromium completed 21 tests. The ten existing visual snapshot tests are opt-in and remained skipped in the standard suite. Automated route checks cover eight viewport widths.
- Manual Chromium checks verified the five GSAP timelines and stable artwork positions at 390px. Three.js rendered the blessing and removed its WebGL canvas at 390px and 1440px using Chromium’s software GPU. Playwright also verified a CSS/GSAP fallback when WebGL was disabled and static confirmation under reduced motion.
- Impeccable returned no findings in the [source audit](impeccable-source.json) or on the final Lotus Lights renders at [390px](impeccable-render-390.json) and [1440px](impeccable-render-1440.json).
- The build warns that the Three.js chunk exceeds 500 kB before compression. It is fetched after a guest requests the animated blessing. Physical mobile GPU performance and cross-browser runs were outside the checks.
