# Emerald Arch: keyboard focus and direct guest details

Scope: REQ-062 (keyboard and touch access) and REQ-024 (essential paths with reduced motion). On the unchanged compiled `/invitations/emerald-arch/` route, the automatic cover dismissed a focused opener and left focus on the document body at 320×568. The DOM's “View event details” button had `display:none` after opening at 320px and at 390px in reduced-motion mode. Guests without JavaScript could read the page by scrolling, but did not have the direct action.

The existing button remains visible after opening and moves focus to the wedding-details heading when activated. A native fragment link provides the equivalent with scripts off. Keyboard focus on the parting cover stays visible until the heading takes over; the transition does not steal focus from elsewhere. The visual reveal duration and hidden replay/flip controls are unchanged.

Local production build: 42 Astro pages. Native Chromium: 4/4, including the existing Emerald catalogue-return regression, a timed closing focus handoff and 44px control at 320×568, 390×844 reduced-motion touch, and 320×568 no-JS native link. Not a physical-phone or hosted deploy test, and not a claim about paid invitation rendering.
