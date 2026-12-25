# Album controls: static contrast and keyboard-focus regression · 25 December 2026

Base main: `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. [Coordination ledger #111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8060551146); narrow static UI reservation only. Apply [UX-01.A/C/E](../requirements/professional-ui-ux-v1.md) meaningful boundary/focus contrast and reflow checks, preserve [DESIGN.md](../../../DESIGN.md) existing artwork, brand and composition. Prior album approval/provider workflow is outside this change and remains unresolved, with no acceptance claim.

## Observed and corrected

The exact album CSS used decorative `--a-rule: #c9c9bc` for functional control borders. Lab text inputs/selects used `#c7cabc`. These were below the 3:1 meaningful UI boundary criterion. The existing keyboard outline `#c57d49` was also below 3:1 on the gray album tray. Measured ratios (opaque colors; WCAG relative luminance formula):

| Foreground against background | Before | After |
|---|---:|---:|
| Album enabled border on input `#fffefa` | 1.66:1 | 3.66:1 |
| Album enabled border on paper `#fcf9f4` | 1.59:1 | 3.52:1 |
| Album enabled border on tray `#e9e8df` | <3:1 | 3.01:1 |
| Lab enabled border on input `#fffefa` | 1.65:1 | 3.66:1 |
| Lab enabled border on panel `#f6f5ed` | <3:1 | 3.38:1 |
| Album keyboard outline on tray `#e9e8df` | 2.67:1 | 5.18:1 |
| Album keyboard outline on paper `#fcf9f4` | 3.12:1 | 6.06:1 |

Scope of correction: existing enabled text/button/select/textarea boundary selectors use the established Studio green `#78897e` through a dedicated token. `:where(:enabled)` keeps specificity low, so primary button, borderless photo frame and selected spread overrides retain their existing appearance; disabled controls retain existing styles. Lab checkbox and album range specializations are unchanged. Keyboard outline reuses the existing album copper `--a-copper: #8e4e38`, retaining its 3px solid width and 3px offset; lab focus color and decorative copper/rules remain unchanged. No new visual direction, layout, product behavior, data handling or dependency.

## Executed static verification

Exact baseline CSS Git blob `9088a2607016ae5dae68fbac7eba038f5dde741b`. Isolated source-only static fixture, Node 24.24.0, root-pinned Playwright 1.65.1, scratch-only Chromium 158.0.8127.0 from `@sparticuz/chromium@158.0.1`. The browser dependency was installed only in scratch; no repository dependency/config change. Fixture includes fictional labels, empty artwork and in-memory stylesheet only. No product scripts, external URLs, network requests, real account/media, or private workflow.

- RED unchanged base: `node --test studio-source/album/control-contrast-static.test.mjs` reproduced **0/2 source assertions passed**, two causal failures (1.66:1 and 2.67:1); browser was not invoked in this baseline run.
- GREEN corrected CSS: source assertions 2/2 passed; browser fixture independently executed using the same test against the exact candidate CSS, **3/3 total passed**, zero failed/skipped (50.08 s).
- Browser confirmed computed enabled borders and disabled styles, unchanged primary/selected-spread/borderless-frame treatments, keyboard Tab progression skipping disabled field, solid existing-width focus ring at tray/paper/lab and no horizontal overflow for the fictional fixture at 320, 360, 390, 768 and 1440 CSS pixels. Reduced-motion preference was set. This is static CSS geometry, not a whole application or physical-device result.

Reproduce from an authorized checkout with installed project dependencies and a readable local Chromium binary:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test studio-source/album/control-contrast-static.test.mjs
```

Without the Chromium environment variable, the two deterministic source assertions run and the browser test explicitly skips. Candidate exact tested CSS blob `045ddd92fae038c15bdfe7fc76431e962af6c1cd` and test blob `5197035e5ff3b3bde9764ba90e1f21039e59ff57` verified locally by Git hash-object.

No hosted route, actual album application, production, data handling, authorization, storage, release, full repo build or formal acceptance verification. Independent reviewer must rerun on the exact integrated revision and actual permitted product surface before release. Other UX-01 tasks (full keyboard/assistive-tech coverage, target sizes, actual labels and loading/empty/error states, multilingual fluency, photographs, physical-device testing, contrast over real artwork and screenshots) remain open. Source-only CSS rollback preserves original behavior; no data migration needed.
