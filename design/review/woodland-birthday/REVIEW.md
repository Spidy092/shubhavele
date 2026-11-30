# Woodland Birthday guest-flow review

Reviewed 2026-11-30 in local Playwright Chromium at 360, 390, 768 and 1440 CSS px. Touch tests used browser emulation. This pass records the existing invitation.

## Findings

1. **The opened cover presents two ways to do the same thing.** Before the turn, “Turn the page” and “Go to event details” offer a meaningful choice. Afterward, “View event details” appears alongside the existing details link. Both move focus to the same heading. Keep the skip available before the opening and one clear continuation after it. [Cover](cover-390.png) · [Opened cover](opened-390.png)
2. **The next illustrated scene arrives after the entire logistics block.** The reveal clearly uncovers the cake. Guests reach the second fox illustration after music and sharing controls, the full schedule and the venue. The direct details route is useful and should stay immediate. Consider bringing a visual cue from the next scene into the cover-to-details handoff. [Details](details-390.png) · [Follow the fox](story-390.png)

Both observations were confirmed in a separate review.

## Executed checks

At 360px and 390px, touch opened the cover, continued into details, and exposed all three schedule entries and a Google Maps URL with the intended Cubbon Park query. Keyboard activation and direct skip focused the details heading. Reduced motion disabled the page-turn transition. The details jump and directions remained accessible with JavaScript disabled. Music started only on request and could be paused. Chromium’s share fallback copied the demo URL.

Image decoding and horizontal layout checks passed at all four widths. The recorded run had no uncaught JavaScript or failed HTTP responses. Axe returned no WCAG A/AA-tagged violations in the tested mobile states. These results describe browser checks, with no physical-device or external Maps verification.

[Checks](checks.json) · [Sources scan](impeccable-source.json) · [390px Impeccable](impeccable-rendered-390.json) · [360px Impeccable](impeccable-rendered-360.json). The rendered detector flagged the redundant heading kicker at both sizes and gave advisory flags for the frame shadow and short last lines. The screenshot evidence above identifies the guest-flow priorities.
