# Little Moon guest-flow review

Reviewed 2026-11-30 on local Playwright Chromium. Cover screenshots at 360, 390, 768 and 1440 CSS px. Touch was emulated. House Lights approval applies to the homepage; this review covers the existing invitation.

1. **Two controls lead to the same details.** The cover’s direct skip is useful before the reveal. Afterward, “View event details” appears alongside “Go to event details.” Both focus the same heading. This is the same post-reveal issue observed in Woodland Birthday. [Cover](cover-390.png) · [After reveal](opened-390.png)
2. **The reveal is subtle.** The crescent is already fully visible before the tap. Lifting the cloud overlay mostly changes the sky’s brightness. The next scene supplies a clearer visual development by moving from the moon to the biscuits and tea setting. [Before](cover-390.png) · [After](opened-390.png) · [Next scene](story-390.png)
3. **The wish wording is ambiguous.** The story mentions room to write a wish, but the page has no guest wish input. If the copy is intended as an in-person activity, name where it happens using confirmed event details. [Story copy](story-390.png)

Independent review confirmed the duplicate action and the ambiguous wish wording.

## Executed checks

At 360px and 390px, touch revealed the scene and opened details. All three schedule entries were visible, and the Google Maps link contained the intended Lalbagh Botanical Garden query. Keyboard activation and skip focused the details heading. Reduced motion disabled the transition. Music remained paused until requested and could be paused again. Chromium copied the demo URL via the share button. The schedule and directions link stayed available with JavaScript disabled.

All four viewport checks passed image loading and horizontal layout. No uncaught JavaScript or failed HTTP responses were recorded. Axe returned zero WCAG A/AA-tagged violations in the tested mobile states. Maps navigation and physical devices were outside this browser run.

[360px event details](details-360.png) · [Checks](checks.json) · [Source detector](impeccable-source.json) · [390px rendered detector](impeccable-rendered-390.json) · [360px rendered detector](impeccable-rendered-360.json).
