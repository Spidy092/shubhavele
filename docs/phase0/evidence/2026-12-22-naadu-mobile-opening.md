# Naadu: real mobile demo opening and skip

Baseline: exact Naadu source, stylesheet and shared runtime as on `b9cff059876e59956e1676c33726a647cffb0879` and unchanged on `f48645df9cef562573de9fe18a2b4c5d0a0bb6a8`.

- **Before, 320×568:** after 4.6 seconds without activation the ticket was gone, the demo had opened, and keyboard focus had fallen from the ticket to the document body. The skip link was hidden even with JavaScript disabled.
- **Before, 390×844, reduced motion:** “Back to the ticket” immediately put the page back in the opened state. The ticket never stayed available.
- **After:** the hero waits for an explicit action, and a 44px “Skip to wedding details” link is visible with or without JavaScript. The real ticket punch still animates on opt-in with motion enabled. Skipping sets the story open without playing the punch or audio. The detail button and replay are reachable after the reveal. The narrow-phone text stays clear of the fixed music control. Replay returns focus to a ticket that stays in place, including reduced motion.

No Naadu artwork, copy in the guest sections, private editor, payments, catalogue entry, or shared motion runtime changed. This is the existing public-route demo tested on a local production build, not a public deployment or evidence of paid invitation parity.

Verification: 42-page Astro build; 4/4 native Chromium regressions, including the usual route-to-catalogue test. New phone cases exercised 320px touch/keyboard, 390px reduced motion, and 320px no JavaScript. No physical device or hosted rollout tested.
