# Mysuru Royal catalogue sample — native gallery dialog

Source-only bounded UX-01 correction to the existing real sample route `/invitations/mysuru-royal/`. Selected because it is an existing distinctive Karnataka wedding design, not because usage statistics were available. Does not modify customer snapshot renderer V1/V4 or any paid/frozen invitation, creative art, music, provider, schema or route.

## Reproduction and correction

Exact current main preimages: Invitation.astro ce1ccd48c5d5976b568b0d1b27572c354a7e350b, styles b5ce0cad40d91d23d48ed22bef032be1e0c0c915, demo 63b1fd459197a826feb98e0f68a6c436b681d120. Scoped actual Astro sample with all 15 source/dependency blobs verified. On actual Chromium 158.0.8127.0 at 320px, Enter opened the original second artwork with its exact src/alt/caption; the only modal Close button had focus. Tab escaped focus, RED 0/1 (expected focused, received inactive). Existing modal ARIA did not make background inert.

Convert only this existing lightbox into native dialog, and use small reusable `src/templates/shared/gallery-dialog.ts` explicit-control helper. Native modal behavior, actual first/last Tab cycle, Escape/Close/backdrop exact focus return, previous scroll overflow restored on every close. One Close remains the sample's only gallery action; no arrows, assets, animation or creative changes invented. Existing artwork src/alt/caption handling preserved; 44px target and visible keyboard focus. Reusable helper tested for multiple explicitly passed controls, disabled control filtering and rapid close/reopen event safety, but not adopted by other templates in this change. Naadu already corrected separately by PR81 and is untouched.

Primary sources verified 2026-12-24 UTC: [WAI-ARIA APG modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [HTML native dialog](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-dialog-element). No certification claims.

## Evidence

Exact lock-pinned shared dependencies restored after executor reset (Astro 7.4.13, Playwright; actual local Chromium 158.0.8127.0). Scoped actual sample Astro build passed after fix. Existing Mysuru artwork raster files were not locally materialized; no fetched or substituted art, no visual-fidelity claim. Browser blocks external origins and audio; isolated local server never serves audio. Source-controlled demo content only, no customer data.

- Real sample Playwright **6/6 (11.7s)** across 320/360/390/768/1440px and a 390px touch context, reduced/normal preferences: source gallery opens correct artwork identity, repeated Tab / Shift+Tab stay on sole Close, programmatic background focus denied by native modal, 44px control inside viewport, wheel cannot scroll document behind overlay, Escape, button and backdrop close restore original activation focus and existing overflow.
- Final combined **7/7 (12.7s)** includes all six actual sample cases plus a real Chromium local isolated helper fixture with multiple controls, disabled control, forward/back cycling, synchronous close/reopen before the older asynchronous close event, native programmatic close cleanup/focus retention. No external media, no modified existing tests.
- Reproduction command with standard local preview: `npx playwright test tests/mysuru-gallery-access.spec.ts`. Independent review and full release build required. Cross-engine, physical phone, image rendering and screen reader field acceptance not executed.

The earlier 18-component static ARIA-modal inventory indicates potential other samples worth checking, not 18 individually reproduced defects. This PR fixes only one distinct, actually reproduced sample. Prior paid versions and art are unchanged.
