# Chromium comparison · REQ-076

Both worktrees used the locked dependencies, /usr/bin/chromium 156.0.8078.79 and npm test -- --trace off --reporter=list. Default two workers. Candidate build included the Wave 5 panel and route changes. Later test-only changes and documentation do not enter the build. No changes to shared specs or pages.

| Tree | Total | Passed | Failed | Skipped | Minutes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Main 10d50d59 | 497 | 401 | 86 | 10 | 40.5 |
| Candidate | 497 | 395 | 92 | 10 | 54.0 |

84 tests failed in both runs. All eight candidate-only failures passed when rerun on the same candidate with --workers=1. No reproducible additional failure identified. This does not establish suite stability or prove why these outcomes varied. The first, interrupted four-worker trial with tracing retained on failure had 2 passes, 7 failures, 2 interruptions and 486 unrun. It is excluded from both complete counts. Guestbook-specific Chromium coverage runs separately through Node.

## Candidate-only failures and serial results

- Passed · tests/blush-minimal.spec.ts:77:1 › auto-opens within 15s (sampled at 0/5/10/15s) as blush bloom unfurls and fits 1280x800 (17.5s)
- Passed · tests/blush-minimal.spec.ts:147:1 › 390px cover monogram + visible bloom + countdown, drag petals drift & regather, scroll stem-line, single petal >1% (20.9s)
- Passed · tests/branding.spec.ts:65:1 › approved branding loads at its original aspect ratio without crowding navigation (58.2s)
- Passed · tests/carousel.spec.ts:90:3 › Invitation templates 3D showcase carousel › auto-rotates continuously at ~4s per card (sampled at 0s, 5s, 10s, 20s) and updates aria-live status (22.1s)
- Passed · tests/carousel.spec.ts:219:3 › Invitation templates 3D showcase carousel › supports touch swipe on mobile with zero horizontal overflow across 320/360/390/768/1440 (6.9s)
- Passed · tests/deepa-muhurtham.spec.ts:74:1 › fits six viewports and can skip the gate (12.3s)
- Passed · tests/homepage-sections.spec.ts:317:3 › Homepage non-carousel sections (House Lights 3D & interactive) › how-it-works: staggered step reveals and scroll-linked figure scale (3.5s)
- Passed · tests/kalyanam.spec.ts:77:1 › auto-opens within 15s (sampled at 0/5/10/15s) with zero clicks and zero console/page errors (16.1s)

## Main only

- tests/little-moon.spec.ts:3:1 › little-moon cloud-lift opening, distinctive sections, and heading order
- tests/mysuru-gallery-access.spec.ts:3:2 › Mysuru Royal sample enlarged photo stays keyboard accessible at 390

## Both runs

- tests/blush-minimal.spec.ts:391:1 › keyboard open, skip link, replay, reduced-motion and no-JS keep content visible
- tests/invitations.spec.ts:104:1 › editable Kannada and long content, missing venue, reset, audio and sharing
- tests/invitations.spec.ts:157:1 › axe checks WCAG A and AA rules on home and the four open demo states
- tests/invitations.spec.ts:195:3 › little-moon touch reveal can replay and always provides a route to details
- tests/invitations.spec.ts:195:3 › woodland-birthday touch reveal can replay and always provides a route to details
- tests/invitations.spec.ts:303:1 › See the back flips the opening scene and reveals the story on the reverse
- tests/invitations.spec.ts:32:3 › little-moon opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › lotus-lights opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › marigold-courtyard opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › mysuru-royal opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › nam-mane opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › peacock-hall-3d opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › petal-post opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › sealed-in-gold opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › silk-and-kolam opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › temple-doors opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:32:3 › woodland-birthday opens, has guest information, and returns to the catalogue
- tests/invitations.spec.ts:56:1 › all routes fit seven viewports and load local images
- tests/invitations.spec.ts:83:1 › reduced motion, skip during reveal, and touch controls
- tests/kalyanam.spec.ts:164:1 › 390px monogram without scroll, countdown ticks, kolam draws, petals fall and gather, turmeric wash & muhurtham bloom
- tests/kalyanam.spec.ts:362:1 › keyboard open, skip link, reduced-motion and no-JS keep content visible
- tests/lotus-lights.spec.ts:15:1 › lotus-lights opens from dusk cover with story-and-gallery-first order and text countdown
- tests/marigold-courtyard.spec.ts:15:1 › marigold-courtyard has its own sections and courtyard order
- tests/mysuru-royal.spec.ts:15:1 › mysuru-royal has cover-free gate opening, distinctive sections and editorial order
- tests/nam-mane.spec.ts:15:1 › nam-mane housewarming has its own sections, order, and no wedding RSVP
- tests/peacock-hall-3d.spec.ts:15:1 › peacock-hall-3d cover, 3D card spin, sections, and heading order
- tests/per-template-layouts.spec.ts:1081:1 › keyboard Enter on the open control opens the invitation instantly
- tests/per-template-layouts.spec.ts:1112:1 › criterion 1: openings obey their trigger, sampled at 0/5/10/15s
- tests/per-template-layouts.spec.ts:1186:1 › criterion 2: every below-fold section reveals on scroll on all 14 templates
- tests/per-template-layouts.spec.ts:1243:1 › criterion 4: ambient particles change more than 1% of VISIBLE SCREEN pixels over 2s with no input
- tests/per-template-layouts.spec.ts:1310:1 › criterion 5: button inventory maps every button to a real action on all 14 templates
- tests/per-template-layouts.spec.ts:1370:1 › criterion 6a: reduced motion shows all content on all 14 templates
- tests/per-template-layouts.spec.ts:20:1 › emerald-arch has its own sections in artifact order
- tests/per-template-layouts.spec.ts:76:1 › temple-doors has its own sections in story-first order
- tests/per-template-layouts.spec.ts:796:1 › scratch card reveals on keyboard Tab-focus alone, with no click or keypress
- tests/per-template-layouts.spec.ts:894:1 › openings resolve on load or after the Naadu ticket punch
- tests/petal-post.spec.ts:136:1 › petal-post slide-flip: rotation over time, drag-to-peek, interruption, keyboard and reduced motion
- tests/petal-post.spec.ts:373:1 › petal-post music: single load attempt logged, envelope tap starts song, toggle & single audio element at 390px
- tests/petal-post.spec.ts:37:1 › petal-post has its own sections and letter-first order
- tests/petal-post.spec.ts:459:1 › all 19 pages have exact business contact links in the footer
- tests/petal-post.spec.ts:68:1 › petal-post responsive layout, button centring, venue wrap, dates and no duplicate #details link
- tests/rajdwar.spec.ts:141:1 › 390px keystone monogram + countdown, drag gate doors >30deg, scroll walk-through & ambient motion >1%
- tests/rajdwar.spec.ts:252:1 › canonical dates, single programme, branding, music FAB, wishes, overflow at 320-1440, axe WCAG AA
- tests/rajdwar.spec.ts:381:1 › keyboard open, skip link, replay, reduced-motion and no-JS keep content visible
- tests/rajdwar.spec.ts:77:1 › auto-opens within 15s (sampled at 0/5/10/15s) with CSS 3D palace gates and fits 1280x800
- tests/royal-nikah-emerald.spec.ts:161:1 › monogram visible at 390px without scroll, countdown ticks, drag shifts lattice and lights names, scroll lights arches, >1% ambient motion
- tests/royal-nikah-emerald.spec.ts:341:1 › keyboard open, skip link, reduced-motion and no-JS keep content visible
- tests/sealed-in-gold.spec.ts:15:1 › sealed-in-gold has wax-seal cover, tiles, milestones and letterpress section order
- tests/silk-and-kolam.spec.ts:15:1 › silk-and-kolam has its own sections and editorial order
- tests/studio-ceremony-reorder.spec.ts:45:1 › repeated Enter keeps the moved ceremony action and preserves hidden visibility
- tests/studio-ceremony-reorder.spec.ts:64:1 › touch moves a ceremony and keeps its fields attached to the same row
- tests/studio-dashboard.spec.ts:117:1 › preserves conflicting local edits until the user chooses a resolution
- tests/studio-dashboard.spec.ts:131:1 › gated sandbox workflow uses the configured amount and waits for server proof before publishing
- tests/studio-dashboard.spec.ts:188:1 › test release does not collect credentials when Pages serves its HTML fallback for API routes
- tests/studio-dashboard.spec.ts:713:1 › a late initial return read does not switch away from a deliberately selected invitation
- tests/studio-dashboard.spec.ts:72:1 › signed-out studio offers configured sign-in methods and email can open the dashboard
- tests/studio-dashboard.spec.ts:84:1 › creates an invitation, autosaves upload and ordered sections, and hides disabled sharing and checkout
- tests/studio-dashboard.spec.ts:882:1 › an unfinished return check cannot withhold checkout or set a warning on a different invitation
- tests/studio-preview-withdraw.spec.ts:16:38 › preview withdrawal stays scoped to a confirmed owner action, sharing enabled: false
- tests/studio-preview-withdraw.spec.ts:16:38 › preview withdrawal stays scoped to a confirmed owner action, sharing enabled: true
- tests/studio-private-preview-save-feedback.spec.ts:130:1 › repeated activation while preview waits keeps one popup, one save and one preview read
- tests/studio-private-preview-save-feedback.spec.ts:154:1 › choosing another owned invitation cancels the earlier preview without stale feedback or a preview request
- tests/studio-private-preview-save-feedback.spec.ts:78:1 › private preview failure is explained beside the same control and retry opens only the saved revision
- tests/studio-return-publishing-shortcut.spec.ts:28:35 › confirmed return publishing shortcut: owner chooses a different invitation after confirmation
- tests/studio-section-context-retry.spec.ts:126:37 › does not offer a contextual retry for a 403 draft rejection
- tests/studio-section-context-retry.spec.ts:126:37 › does not offer a contextual retry for a 409 draft rejection
- tests/studio-section-context-retry.spec.ts:126:37 › does not offer a contextual retry for a 422 draft rejection
- tests/studio-section-context-retry.spec.ts:126:37 › does not offer a contextual retry for a 429 draft rejection
- tests/studio-section-context-retry.spec.ts:141:1 › an invalid local field clears a previous transient retry offer without sending it again
- tests/studio-section-context-retry.spec.ts:158:45 › offline edit retries once on reconnect at 1440
- tests/studio-section-context-retry.spec.ts:158:45 › offline edit retries once on reconnect at 320
- tests/studio-section-context-retry.spec.ts:158:45 › offline edit retries once on reconnect at 360
- tests/studio-section-context-retry.spec.ts:158:45 › offline edit retries once on reconnect at 390
- tests/studio-section-context-retry.spec.ts:158:45 › offline edit retries once on reconnect at 768
- tests/studio-section-context-retry.spec.ts:176:39 › reconnect after save response 0
- tests/studio-section-context-retry.spec.ts:176:39 › reconnect after save response 202
- tests/studio-section-context-retry.spec.ts:176:39 › reconnect after save response 403
- tests/studio-section-context-retry.spec.ts:176:39 › reconnect after save response 409
- tests/studio-section-context-retry.spec.ts:66:30 › contextual retry keeps focus, section identity and save version at 320 px
- tests/studio-section-context-retry.spec.ts:66:30 › contextual retry keeps focus, section identity and save version at 390 px
- tests/studio-section-pointer-layout.spec.ts:4:1 › Add section stays beneath the pointer when the previous section loses focus
- tests/studio-section-save-state.spec.ts:62:30 › the active section shows acknowledged and failed draft saves at 320 px
- tests/studio-section-save-state.spec.ts:62:30 › the active section shows acknowledged and failed draft saves at 390 px
- tests/studio-section-undo.spec.ts:49:1 › private section undo restores exact gallery identity, order, hidden state and keeps newer edits
