# Compatibility with the previous catalogue

The baseline is a separate Astro build of commit `eeff1f9` made using the same installed packages. The comparison was recorded on 20 December 2026. See the [full test inventory](regression.csv) for individual results and [verification notes](checks.md) for the new template.

## Page comparisons

All 29 existing invitation documents, including the separate standalone route, and all 33 existing calendar files matched after normalising generated asset hashes and calendar build stamps. The desktop Chrome screenshot check compared the first viewport with scripting off, reduced motion on, fonts ready and animations disabled. It used the unmodified PNG bytes for equality. These checks cover the earlier guest pages. The home collection itself gained the new design and filter.

An initial comparison matched all 58 frames. After the final calendar and playback edits, 56 frames matched immediately. Naadu at 320 px and Woodland Birthday at 1440 px differed on that pass. After waiting for all images to decode, each page matched the baseline twice at each size.

| Invitation | 320 × 568 | 1440 × 900 |
| --- | --- | --- |
| `bengaluru-in-bloom` | match | match |
| `blush-minimal` | match | match |
| `chandni-mahal-3d` | match | match |
| `cinematic-night` | match | match |
| `classic-ivory` | match | match |
| `deepa-muhurtham` | match | match |
| `deepotsav` | match | match |
| `emerald-arch` | match | match |
| `ivory-editorial` | match | match |
| `kalyanam` | match | match |
| `kankotri` | match | match |
| `little-moon` | match | match |
| `lotus-lights` | match | match |
| `mallige-morning` | match | match |
| `marigold-courtyard` | match | match |
| `mysuru-royal` | match | match |
| `naadu` | match on two repeats | match |
| `nam-mane` | match | match |
| `panna` | match | match |
| `peacock-hall-3d` | match | match |
| `petal-post` | match | match |
| `rajdwar` | match | match |
| `royal-nikah-emerald` | match | match |
| `sealed-in-gold` | match | match |
| `silk-and-kolam` | match | match |
| `temple-doors` | match | match |
| `thiruvathira` | match | match |
| `vikram-kavya` | match | match |
| `woodland-birthday` | match | match on two repeats |

## Chrome regression suite

Across the 252 other cases, 174 passed, 68 failed and 10 pinned screenshot cases were skipped by the project’s default settings. Of the failing cases, 68 also failed on the unmodified build.

The original suite was split into batches after a local test process stopped. Each title counts once. The comparison used the same test names from the clean checkout and separate preview ports. An empty baseline cell in the CSV means that case was outside the rerun. This is a comparison of outcomes. Timing-sensitive checks can stop at different assertions. In particular, the home collection test stopped at hover angle on one build and reveal delay on the other. The Petal Post interaction test also stopped at different assertions.

Examples reproduced in both builds include a missing hero monogram selector on Blush Minimal and Chandni Mahal 3D and an expected “View event details” button on Mysuru Royal, Lotus Lights and Petal Post. No older invitation layout was changed to satisfy these tests.

| Test file | Passed | Failed | Skipped | Failures also seen in clean build |
| --- | ---: | ---: | ---: | ---: |
| [bengaluru-in-bloom.spec.ts](../../../tests/bengaluru-in-bloom.spec.ts) | 15 | 0 | 0 | 0 |
| [blush-minimal.spec.ts](../../../tests/blush-minimal.spec.ts) | 0 | 4 | 0 | 4 |
| [branding.spec.ts](../../../tests/branding.spec.ts) | 2 | 0 | 0 | 0 |
| [carousel.spec.ts](../../../tests/carousel.spec.ts) | 6 | 0 | 0 | 0 |
| [chandni-mahal-3d.spec.ts](../../../tests/chandni-mahal-3d.spec.ts) | 1 | 3 | 0 | 3 |
| [cinematic-night.spec.ts](../../../tests/cinematic-night.spec.ts) | 2 | 0 | 0 | 0 |
| [classic-ivory.spec.ts](../../../tests/classic-ivory.spec.ts) | 1 | 3 | 0 | 3 |
| [deepa-muhurtham.spec.ts](../../../tests/deepa-muhurtham.spec.ts) | 6 | 0 | 0 | 0 |
| [deepotsav.spec.ts](../../../tests/deepotsav.spec.ts) | 3 | 0 | 0 | 0 |
| [homepage-sections.spec.ts](../../../tests/homepage-sections.spec.ts) | 5 | 1 | 0 | 1 |
| [invitations.spec.ts](../../../tests/invitations.spec.ts) | 8 | 19 | 0 | 19 |
| [ivory-editorial.spec.ts](../../../tests/ivory-editorial.spec.ts) | 4 | 0 | 0 | 0 |
| [kalyanam.spec.ts](../../../tests/kalyanam.spec.ts) | 2 | 2 | 0 | 2 |
| [kankotri.spec.ts](../../../tests/kankotri.spec.ts) | 4 | 0 | 0 | 0 |
| [little-moon.spec.ts](../../../tests/little-moon.spec.ts) | 0 | 1 | 0 | 1 |
| [live-catalogue-parity.spec.ts](../../../tests/live-catalogue-parity.spec.ts) | 4 | 0 | 0 | 0 |
| [lotus-lights.spec.ts](../../../tests/lotus-lights.spec.ts) | 0 | 1 | 0 | 1 |
| [mallige-morning.spec.ts](../../../tests/mallige-morning.spec.ts) | 2 | 0 | 0 | 0 |
| [marigold-courtyard.spec.ts](../../../tests/marigold-courtyard.spec.ts) | 2 | 1 | 0 | 1 |
| [mobile-name-spacing.spec.ts](../../../tests/mobile-name-spacing.spec.ts) | 1 | 0 | 0 | 0 |
| [mysuru-royal.spec.ts](../../../tests/mysuru-royal.spec.ts) | 0 | 1 | 0 | 1 |
| [nam-mane.spec.ts](../../../tests/nam-mane.spec.ts) | 2 | 1 | 0 | 1 |
| [no-rsvp.spec.ts](../../../tests/no-rsvp.spec.ts) | 29 | 0 | 0 | 0 |
| [panna.spec.ts](../../../tests/panna.spec.ts) | 8 | 0 | 0 | 0 |
| [peacock-hall-3d.spec.ts](../../../tests/peacock-hall-3d.spec.ts) | 0 | 1 | 0 | 1 |
| [per-template-layouts.spec.ts](../../../tests/per-template-layouts.spec.ts) | 20 | 17 | 0 | 17 |
| [petal-post.spec.ts](../../../tests/petal-post.spec.ts) | 3 | 4 | 0 | 4 |
| [rajdwar.spec.ts](../../../tests/rajdwar.spec.ts) | 0 | 4 | 0 | 4 |
| [research.spec.ts](../../../tests/research.spec.ts) | 2 | 0 | 0 | 0 |
| [royal-nikah-emerald.spec.ts](../../../tests/royal-nikah-emerald.spec.ts) | 2 | 2 | 0 | 2 |
| [save-date.spec.ts](../../../tests/save-date.spec.ts) | 21 | 0 | 0 | 0 |
| [sealed-in-gold.spec.ts](../../../tests/sealed-in-gold.spec.ts) | 0 | 1 | 0 | 1 |
| [silk-and-kolam.spec.ts](../../../tests/silk-and-kolam.spec.ts) | 2 | 1 | 0 | 1 |
| [studio-dashboard.spec.ts](../../../tests/studio-dashboard.spec.ts) | 6 | 0 | 0 | 0 |
| [thiruvathira.spec.ts](../../../tests/thiruvathira.spec.ts) | 5 | 0 | 0 | 0 |
| [vikram-kavya.spec.ts](../../../tests/vikram-kavya.spec.ts) | 6 | 0 | 0 | 0 |
| [visual.spec.ts](../../../tests/visual.spec.ts) | 0 | 0 | 10 | 0 |
| [woodland-birthday.spec.ts](../../../tests/woodland-birthday.spec.ts) | 0 | 1 | 0 | 1 |
