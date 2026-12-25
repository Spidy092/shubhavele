# Dot K · Public homepage navigation and branding regression (developer candidate)

**Date:** 25 December 2026 UTC. **Base:** `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. **Scope:** REQ-062 / UX-01.C,E / public catalogue entry. Coordination reservation [#111 comment](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8060450606). Source/test work; no formal acceptance or release.

## Observed problem and approval boundary

[Agent 1's reconciliation](https://github.com/Spidy092/shubhavele/blob/dd6625bbd686b9cab04b9d9df50e73048daec94d/docs/agents/agent-1/reconciliation-20261225/controller-report.md) reported `tests/branding.spec.ts:26` reading a null mobile navigation box in the full repository browser suite. That was not by itself evidence of lost navigation functionality. The mobile stylesheet used `display:contents` on the named nav and separately reordered its children: the last DOM link, Sign in, was moved visually into the logo row. Chromium still found one named navigation landmark and four visible links, with no baseline horizontal overflow. However a user tabbing Logo → Collection → Save the Date → How it works jumped backwards up the page to Sign in. This independent layout finding supports a narrow correction rather than just weakening the test.

The [W3C focus order guidance](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) and [reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) (both checked 25 December 2026) informed keeping the order meaningful and the links readable within 320 CSS px. This documents a concrete user experience, not a whole-page WCAG certification. UX-01 requires visible, unobscured focus, actual destinations and 44px touch targets. D03's English/Kannada/Hindi direction requires separate fluent copy and font acceptance; no translations are being approved or added here.

## Isolated change

Only the mobile `max-width:620px` home header rule is changed. Retain the actual semantic nav flex box, existing right-aligned wrapping, original DOM/keyboard order and the same logo, colors, text, links and 44px minimum height. Remove CSS visual reordering and the pseudo break. Let long labels wrap within the nav and preserve header/brand separation. A narrow header may place Sign in on the next visible row; it remains in the header above the catalogue. At default desktop sizes there is no style change. The current approved homepage has four direct visible nav links, **not** a menu button, overlay or disclosure; no new menu, open/close/Escape behavior, scripts, scroll/focus trap or account/Studio activation was invented.

The original 25 brand route/width checks, actual logo source and decoded aspect ratio, guest invitation footer/source checks, asset errors and favicon/manifest checks remain in `tests/branding.spec.ts`. The homepage test now checks the actual nav box **and** each link's target, full horizontal containment, text fit, no collision with logo/other targets, visually consistent order, real Tab/Shift+Tab navigation and focus outline. Additional tests exercise synthetic enlarged mixed-script labels at all five required widths, real route link destinations, connected catalogue available/empty/reset behavior, footer anchor navigation and no-JavaScript touch navigation. Existing `tests/catalogue-empty-recovery.spec.ts` is unchanged; its all-inventory-empty case remains independent.

No markup, template, asset, shared component, locale configuration, authentication, Studio route, hero art or carousel changed. Existing account links point to the public entry path `/app/` (and the existing anonymous example `/app/?template=naadu`), not a new public Studio grant. The actual auth/Studio flow is outside this assignment. PR #118's carousel files and other team reservations were excluded.

## Developer verification

The private repository CLI checkout remains unauthenticated. For an isolated Chromium fixture, the authorized connector fetched exact homepage header/catalogue/footer source, actual `BrandLogo.astro` markup/style, existing `home.css` and `base.css`, and exact logo WebP (Git blob `8e311c102188ff723ba1cae3baf985ce2868edb1`, independently rehashed locally). The three font packages DM Sans Variable, Barlow Condensed and Noto Sans Kannada were installed at the exact repository lockfile version 5.3.0 in scratch; Hindi used the system fallback, not a newly approved font. The actual inline catalogue filter TypeScript was stripped with Node and executed against the existing extracted DOM with fictional occasion cards, fake artwork and anchor targets. The actual approved logo and source fonts were served locally. No production customer data, external site requests, full Astro build or real invite rendering. Node 24.24.0; isolated portable Chromium 158 from the prior authorized scratch package, same source tree; final check uses Playwright 1.65.1.

| Width | Baseline focus path (CSS px top) | Candidate focus path (CSS px top) |
|---:|---|---|
| 320 / 360 | 60.55 → 60.55 → 60.55 → 13.47; null nav box | 10.39 → 10.39 → 63.98 → 63.98 |
| 390 | 60.55 → 60.55 → 60.55 → 13.47; null nav box | 10.39 → 10.39 → 10.39 → 63.98 |
| 620 (breakpoint probe) | 71.91 → 71.91 → 71.91 → 19.14; null nav box | 10.39 throughout |
| 768 / 1440 | Normal desktop single-row nav | Measured logo/nav/child geometry unchanged |

At 320px the corrected real nav box begins x=111.19, width=188.81, after the logo's right edge at 103.19. All four links are at least 44 × 44 CSS px, no collision or page overflow at 320/360/390/620/768/1440; visible outlines and actual keyboard sequence observed. Logo natural ratio 1.64396; rendered ratios 1.64454 (narrow) and 1.64399 (1440); exact source unchanged. Inspected 320/390px local header screenshots before/after, plus 320px enlarged sample.

The synthetic English/Kannada/Hindi labels enlarged to twice their existing computed font size fitted all five widths 320/360/390/768/1440 without horizontal overflow or clipped link scroll width; long text wrapped and original destinations were preserved. This is a typography/layout stress fixture, not a complete browser zoom or translation approval. The reduced-motion local route reached header Collection → available Wedding → missing Birthday → empty recovery → All focused → How → footer Collection; all-cards-unavailable reported no designs and no ineffective reset. Existing Save the Date and account/editor hrefs were checked without traversing their private flows. Scriptless, reduced-motion touch at 390px reached the same anchors and left all fictional catalogue cards visible with unavailable JS filters hidden. The first scriptless normal-motion automation hit a Playwright stability timeout trying to tap an offscreen header control during native smooth anchor scroll; it is not claimed as a successful normal-motion touch test or as a proven source defect. The controlled reduced-motion touch test passed. Physical touch devices, cross-browser engines, real screen-reader output, actual homepage art and full site routes were not verified.

Final isolated regression exited zero: 20 recorded groups (6 baseline observations, 6 candidate geometry/keyboard, 5 enlarged-text, 3 connected/recovery/scriptless groups), with no failed candidate group in that final run. The revised complete branding spec passed strict standalone TypeScript 6.0.3 checking with pinned Playwright types (1.65.1), and syntax checking. The actual full repository browser suite remains unexecuted here; the revised spec is included for exact-route verification. From a full authorized checkout run:

```sh
npm ci
bash scripts/ph0/run.sh
npm run check
npm run build
npx playwright test tests/branding.spec.ts tests/catalogue-empty-recovery.spec.ts tests/no-rsvp.spec.ts
```

Recheck all actual 25 brand route loads, desktop/mobile screenshots and the approved homepage comp, including any separately integrated #118 candidate, before broad acceptance. Formal accessibility, locale and release checks remain open. This candidate can be reverted without data/schema/authorization effects.
