# Design token specification

[Brand](../../../DESIGN.md) and approved comps govern. Current values below come from source declarations, not a rendered contrast pass.

| Surface | Background / text / accent | Type |
|---|---|---|
| [House Lights](../../../src/styles/home.css) | stage #17121a / pearl #f6f2eb / amber #efad61 | Barlow Condensed display, DM Sans functional |
| [Base](../../../src/styles/base.css) | paper #fcf6ec / ink #4c1f2e / accent #9c542a | Cormorant Garamond Variable, DM Sans Variable, Noto Sans Kannada |
| [Studio web](../../../studio-source/web/app.css) | base #f7f7f0 / ink #243730 / green #25483d | system sans 15px/1.5, Georgia serif |
| [MFA](../../../public/app/operator-mfa.css) | paper #f6f2eb / ink #221b19 / maroon #6b2538 | system sans 1rem/1.55, Georgia serif |

## Proposed shared semantics for comparison

Preserve each surface’s palette. Bind surface, text and action to the relevant row. Define muted, border, focus, error, warning and success per theme after contrast checks. Never use decorative borders alone to identify inputs. Do not recolor the logo. Avoid importing dashboard styles into invitations.

- Type roles in rem at default 16px root: metadata 0.875/1.5, body and controls 1/1.5, section 1.25/1.4, page 1.75/1.25. Compare weights 400/500/600. Tabular figures for comparable amounts. Test Kannada and Hindi conjuncts and actual fallbacks. Devanagari remains a candidate.
- Spacing steps in px at default root: 4 icon gap, 8 related items, 12 compact row, 16 field group, 24 panel, 32 sections, 48 major separation. Use logical properties and relative units. Reduce outer gutters before shrinking content.
- Radius candidates: 6px controls, 12px panels, full rounding only for compact labels. Elevation 0 flat, 1 transient menu with border and 0 4px 12px translucent shadow, 2 modal with backdrop. Native top layer where possible. No information conveyed by shadow alone.
- Aim for 44px touch controls, 3px focus outline with 2px offset. Candidate feedback motion 150ms, no essential transition under reduced motion. Check forced colors and zoom.
- These are review candidates. Compare one actual screen per role before consolidation. Record approved exceptions, font license and fallback metrics. No new font, identity or design approval is implied.
