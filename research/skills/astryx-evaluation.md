# Astryx evaluation

Verified 2026-11-30. Astryx is Meta’s React design system. Its distributed package ships precompiled component CSS and a theme and supports plain CSS use. React and React DOM 19 or later are peer requirements. Core declares a StyleX ^0.19.0 peer, and Neutral requires the matching Core version. The project uses Astro 7.4.13 and plain TypeScript. There was no React integration or React UI before the package installation. The requested npm install resolved Core, CLI and Neutral 0.7.17, StyleX 0.19.2, and React/React DOM 19.3.1 as peer dependencies. The scanned packages declare MIT. The project remains Astro static and no Astryx code is imported by the site.

[Getting Started](https://astryx.atmeta.com/docs/getting-started) · [Repository](https://github.com/meta/astryx) · [Core package](https://github.com/meta/astryx/blob/main/packages/core/README.md) · [Styles](https://astryx.atmeta.com/docs/styling-overview)

| Surface | Evaluation |
|---|---|
| Customer studio | Strong candidate for a narrow React island covering one invited-content form. Assess keyboard flow, long Kannada labels and preview integration. |
| Admin dashboard | Strong candidate for editable tables, menus, dialogs and shared input rules once a dashboard exists. Start with a single operational screen. |
| Forms | Evaluate field descriptions, errors, disabled and pending states with screen readers and 320px. Native Astro forms remain suitable when little state is needed. |
| Checkout | Candidate for presentation controls and states. Payment security, transaction handling and the provider’s hosted payment interface remain separate. |
| Reusable product controls | Consider buttons, text fields, selects, dialogs, toggles and notifications as a coherent set in a React product surface. Measure CSS, JS and interaction trade-offs in the built route. |
| Cinematic templates | Preserve the art-directed static renderer and small native scripts. Guest choreography and theatre-like storytelling need individually designed surfaces. |

The earlier package request was fulfilled with npm lifecycle scripts skipped. The project ran the official CLI initializer with a custom project path after inspecting its write options. [Generated component reference](astryx-component-reference.md). Activate it as a reference for an approved React product surface. Do not introduce a React client runtime, default theme or broad migration during a marketing design audit.
