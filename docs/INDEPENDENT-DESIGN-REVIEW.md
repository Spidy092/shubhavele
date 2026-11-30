# Independent design review

**Reviewed 30 November 2026.** A separate agent reviewed the initial static build, before fixes prompted by this review. The 90/100 threshold has not been validated for any prototype.

The review inspected the home page and four invitations in Chromium at 390 × 844 and 1440 × 900. Keyboard activation on each 390px invitation moved focus to the event details and caused no horizontal overflow. A fresh mobile context per route used 150ms simulated latency, 1.6 Mbps download and 4× CPU throttling. These are single laboratory observations, including loopback delivery for Shubhavele and public delivery for the benchmarks. They do not establish real-user performance, INP, or general superiority. The opening interactions on the public demos were tested with pointer input.

## Scores

Points reflect observed art direction, consistency across scenes, fit for the occasion, guest interactions, and accessible controls. Customization covers the editable content and feedback available to a reviewer. The competitor authoring experiences required separate access, so their visible guest experiences are scored out of 90. Scores are qualitative review judgments calibrated to the same criteria and weights across routes.

| Experience | Visual /25 | Originality /20 | Mobile & performance /15 | Motion /15 | Customization /10 | Culture & language /10 | Accessibility /5 | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Mysuru Royal, wedding | 21 | 15 | 13 | 8 | 6 | 6 | 4 | **73/100** |
| Woodland Birthday, birthday | 21 | 17 | 13 | 9 | 6 | 4 | 4 | **74/100** |
| Nam Mane, housewarming | 20 | 16 | 13 | 6 | 6 | 7 | 4 | **72/100** |
| Little Moon, baby shower | 20 | 16 | 13 | 8 | 6 | 4 | 4 | **71/100** |
| Dil Se Invite, Arjun & Meera | 23 | 16 | 12 | 12 | Unverified | 7 | 2 | **72/90** |
| Invitara, Chandan Baag | 24 | 18 | 10 | 13 | Unverified | 8 | 3 | **76/90** |

## Shubhavele observations

- **Marketing page.** A recognizable arch mark, restrained typography, and rendered invitation make the offer tangible. The mobile hero keeps both entry paths legible. It foregrounds the wedding example, so hosts with other occasions rely on the collection below for context. Axe reported one visible-label and accessible-name mismatch on the homepage in the initial build.
- **Mysuru Royal.** Sandstone, florals, and garnet create a coherent cover. Kannada text has a dedicated language annotation. Semi-transparent doors read as flat masks over an image, and the courtyard is already visible before activation. A modest gallery gives this invitation more visual follow-through than the other three. The architecture reads broadly as palace-inspired. Regional details and Kannada nuance still need a local review.
- **Woodland Birthday.** The gouache fox, yellow-green palette, book border, and cake reveal have the most distinctive relationship between subject and interaction. The shared details section returns to a generic invitation structure immediately after the single page turn. A distinct party scene would extend the storybook premise.
- **Nam Mane.** A carved threshold, brass lamp and Kannada welcome communicate the occasion immediately. The doorbell control triggers a small light change. A deliberate response from the doorway or lamp would make the action intelligible even with music off.
- **Little Moon.** Periwinkle artwork, centered typography, and the wide arched scene provide a quiet tone. The translucent cloud layers recede, with no follow-up beat before the standard details screen. The English-only sample provides limited evidence for culturally specific personalization.
- **Guest flow.** Dates and a direct event-details link are available on the first screen. The fact that these are fictional demos was hidden in the narrow header at review time. After a successful reveal, the page scrolls to logistics, which is helpful for retrieval but makes the resolved artwork hard to take in.
- **Editing.** Names, date, venue and text can be previewed with minimal friction. At review time an edited starting time changed the machine-readable timestamp and countdown without producing a visible start-time change in the header. The schedule is separate from the edit form. Demo sharing sends the original route, so customization scoring reflects a temporary authoring preview.
- **Accessibility evidence.** All four opened demos returned zero findings in one automated WCAG A/AA-tagged axe scan. This covers automated checks only. The score reserves a point for assistive-technology and real-device verification.

## Public benchmarks

- **Dil Se Invite.** The gate resolves into a full-bleed palace view, with a story timeline and persistent links to RSVP and events. The additional scene and explicit navigation create a more developed journey than the local wedding sample. Theme switching is visible in the guest demo. An axe scan of the initial mobile state reported required ARIA children, contrast, and label/name findings. The interactive RSVP flow was observed in the DOM without submitting a response. [Live demo](https://dilseinvite.in/demo/arjun-meera/)
- **Invitara.** The seal interaction takes place on the illustrated envelope itself. The same garden returns in the post-opening image and at different times of day through the function schedule. That continuity makes location and chronology part of the art direction. A chrome control changes from opening to post-opening state. The initial mobile scan reported a scrollable-region focus finding. The letter artwork completed on an unthrottled visual visit. [Live demo](https://invitara.co.in/demo/chandan-baag/) · [Template and offer](https://invitara.co.in/templates/chandan-baag/)

## Single-run mobile observations

| Route | LCP | Horizontal overflow at 390px |
|---|---:|---:|
| Shubhavele home | 972 ms | 0 px |
| Mysuru Royal | 1,480 ms | 0 px |
| Woodland Birthday | 1,344 ms | 0 px |
| Nam Mane | 948 ms | 0 px |
| Little Moon | 1,212 ms | 0 px |
| Dil Se Invite | 1,560 ms | 0 px |
| Invitara | 3,368 ms | 0 px |

This snapshot was sampled 1.8 seconds after DOMContentLoaded. A late largest paint can fall outside that window. Use the project lab capture artifacts for the reproducible benchmark. [Project screenshot directory](screenshots/) · [Public evidence directory](../research/competitors/screenshots/)

## Highest-priority design changes

1. Make the fictional sample label and visible start time easy to find on a 320px screen.
2. Let activated scenes settle in view. Offer a separate continuation to details and retain the direct skip link and reduced-motion path.
3. Give each template a second scene that carries the original visual idea into the event details. Use page spreads for the birthday, a host's letter for the housewarming, a moonlit constellation for the baby shower, or a staged courtyard view for the wedding.
4. Have Kannada speakers and host families validate the localized copy, visual cues and editable schedules with their own language and customs before releasing customer versions.
