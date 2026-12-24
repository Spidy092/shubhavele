# Deepotsav v1 — living ghats sample personalisation

Private engineering review on 23 December 2026. Exact source basis: review/shubhavele-foundation `012123beb008b92da27c027fc227031a9505a4fa`, with six local files independently compared to their exact GitHub blob hashes:

- Deepotsav Invitation.astro: 10592634e3b3ff1fd621fb6442f2b671253726b2
- Deepotsav styles.css: 1f1430af3292ee588c978c6732b4527a0831d797
- Deepotsav demo.json: 6b407521fefed2086da483e334f8e1f2083dfc18
- shared invitation client: 03989b05a6c8361b6dd2184a3e45f4c809e96eee
- shared details formatters: cec054956ae699e6af4132bbe18888ea28878bd5
- original Deepotsav Playwright spec: a1ed447378dc604dfadd39823cf501a14485a9ef

[PRD v3](../baseline/PRD-v3.md) explicitly identified this template as missing even temporary edit controls. This actual source-route editor is a bounded REQ-004/007 and AT-A UX slice, not overall requirement closure or an authenticated/purchased invitation. D18 rights, approved release, canonical schema, and renderer/publication parity remain unresolved. No new artwork, music, or external integrations. No shared layout, schema, payment, auth or deployment file changed.

## Experience and safeguards

- Same original ghat illustration, lamp drag and keyboard light-up, timed sequential lamps, sky dots, ambient sparks, date and distinct design motifs. The editor uses the template's night-gold palette with a visible, separate sample toolbar and a scrollable modal whose actions remain visible.
- Fictional two names, date/time in IST, venue and dress code for each of the original three independent ceremonies. Wedding entry drives the headline date, venue and live local countdown. The other dates are never silently shifted. The title switches to a balanced wrapping composition only for customised input, preventing long words/content from overlapping either sky or physical lamp scenes.
- The baseline sky is the fixed fictional initials Y&A. A personalised sky must not show those wrong initials. On edit the original dots are hidden and a luminous custom inscription uses the actual names; reset restores the exact original dots. Latin initials may be shortened; the actual browser proved ICU could cut a Kannada conjunct, so non-Latin uses whole first words, not guessed transliteration or pieces of a glyph. Responsive wrap and original Noto Kannada support keep every full name available.
- Original sample illustration, fictional narrative and family sign-off remain clearly labelled examples. The edited preview removes map href and hides share instead of leaking the typed venue or sharing an unchanged URL as if it were personalised. Atomic validation, literal text insertion, cancel/Escape, exact reset, reload-to-sample; no cookies, URL data, network, storage or account/payment. Never use private details in sample controls.
- The native skip target is focusable, including without JS. No-script fallback retains original headline/ceremonies/art/nav. Native reduced motion retains still lamps and no spark canvas/animated custom sky.

## Executable evidence

Commands: `npm run build`; `TMPDIR=<workspace-dir> PLAYWRIGHT_CHROMIUM_EXECUTABLE=<pinned executable> npx playwright test tests/deepotsav-personalization.spec.ts --workers=1`; same command for `tests/deepotsav.spec.ts`.

Actual final revision:
- 42-page Astro build; 3/3 new Chromium tests, including 320/360/390/768/1440, long-name layout and separated sky/lamp scene, independent leap-day IST dates, scoped axe 0, keyboard modal and skip, Unicode Kannada conjuncts, safe text, no storage/network, reset/cancel, scriptless and reduced-motion behavior.
- 3/3 original native browser regression tests, including original sequential sky/lamp and drag/scroll, native countdown, date, responsive captures; observed drag screenshot pixel-change 19.974%, ambient screenshot pixel-change 11.708%. The original spec's countdown selector alone points to the new isolated local-date clock.
- Equal-viewport full-page scriptless original/candidate images retained identical dimensions at all five widths with only 28 differing pixels at each (a tiny 6x8 region in detail text). Personalised captures show no clipped long-name title and visible custom inscription/lamp scenes, including Kannada. New editor scoped axe audit 0 violations. Impeccable source detected no issues; its rendered detector flagged pre-existing smaller countdown labels, intentional glowing lamps and halo. Those are retained in this narrow edit, not considered aesthetic or launch sign-off.
- Initial failing browser attempts independently revealed a real conjunct segmentation issue and an unreliable skip focus path; both addressed; exact final browser tests pass. Physical devices, other browsers, actual purchase/publication, custom section addition/reorder, rights and formal acceptance remain open.

## Reconciliation on main, 24 December 2026

Exact main `2ec7219dbf07be60a86adcabbae2157ed975151e`; recovered the frozen six-file patch (SHA-256 `dd20728945592cd2fa1fc22f744a80bd38fa17138bfd15663fac85e379a2d60f`) and checked all modified Git preimages. The Invitation preimage is now `530a46eaa4006e5e5c598da31bc2996abae10208`; the only patch-context adjustment preserves main's existing audio tag with `preload="none"` and no autoplay. Styles and original test preimages are unchanged; all three additions were absent.

Rebuilt the actual source component and shared dependencies from the exact main Git blobs, with the original six artwork files and the repository lockfile's direct Astro/TypeScript/Playwright versions in an isolated single-route harness. No audio assets copied or played; no deployment. Scoped Astro check: 0 errors, 0 warnings, 3 pre-existing hints. Local single-route build passed. Native Chromium execution of both actual test files: **6/6 passed**, 48.6 seconds, with 19.974% drag and 13.988% ambient screenshot changes, five viewport sizes, accessibility, Unicode, reset, privacy and reduced-motion assertions. The full catalogue build, physical devices, and formal acceptance were not rerun.
