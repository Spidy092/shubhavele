# Blush Minimal · garden roses

Local design review, 2 January 2027. The request was to retain the rose, choose a direction and implement the full invitation with natural-looking images. The design choice here is the implementer's. Owner approval and production release remain separate.

## Connected scene transitions

[Phone walkthrough](transitions-phone.mp4) · [Desktop walkthrough](transitions-desktop.mp4) · 2 January 2027

In the [reference montage](https://www.youtube.com/shorts/2VStuwQHW6M) supplied as a screen recording, the camera turns around a reflective ring, objects pass close to the viewer and type arrives as the subject settles into position. In the earlier [phone](motion-phone.mp4) and [desktop](motion.mp4) captures, each object moved inside its section. Here each movement reveals the next part of the invitation.

1. A gold wedding band turns face-on around the rose. The view moves through the band into the family letter.
2. The Mumbai sea link fills the screen before the skyline settles over the programme. The sky changes from sunset to moonlight.
3. A circular opening reveals the ceremony aisle. The image shrinks into an arch alongside the travel details.
4. The couple’s print turns towards the guest and settles on the paper beside their story.
5. A wax-sealed envelope unfolds and the guestbook rises into view.
6. The band returns, framing the engraved rose above the couple’s signatures.

The scenes follow ordinary scroll in either direction. A short hold at each end keeps each section still for reading. Pause and reduced motion remove the overlays. The invitation remains readable with scripts disabled. A CSS band and still rose cover devices without WebGL 2.

### Review and verification

- Checked all six transitions in Chromium at 320, 360, 390, 768 and 1440 CSS pixels. On narrow screens, widening the bridge view kept both towers in the frame. On desktop the venue photograph now clears the directions before the text appears.
- An independent review at 390 and 1440 px caught the ring crossing the greeting, the flap covering the guestbook heading, and the calendar button appearing before the programme. Delayed the greeting and form, brought the programme and venue headings forward and tied the calendar to the programme. Checked the midpoint, text reveal and reading position again at all five widths.
- The build, type check and 16 selected Chromium tests passed. Coverage includes forward and reverse movement, keyboard focus during the venue reveal, pausing, changes to reduced motion, no JavaScript, no WebGL, the demo guestbook, editing and initial audio requests.
- Impeccable found no source issues. Rendered scans at 390 and 1440 px still flagged small section labels, the large italic serif on desktop and the layered bridge SVG. The labels give context to the names, venue and story. The display face matches the stationery. Drawing the bridge in layers allows the sky, lights, birds and water to move independently.
- The silent recordings use scripted scrolling and a stepped clock at 25 frames per second in local Chromium. The phone viewport is 390 × 844 and the desktop viewport is 1080 × 676. They show the sequence and framing. Actual speed depends on the guest’s gestures and device. Physical phone performance remains unverified.

## Scroll and 3D motion · 2 January 2027

[Phone walkthrough](motion-phone.mp4) · [Desktop walkthrough](motion.mp4). Both silent recordings use local Chromium with a scripted scroll and a stepped animation clock, sampled at 20 fps. The opening is clicked after about 3.4 seconds. The videos show the sequence and framing. Frame rates on physical devices remain unmeasured.

The invitation moves away as the guest scrolls. A rose opens in the space between the family letter and date on phones. On a wide screen, the bloom stays beside them. The illustrated Bandra seafront changes from day to night as the programme comes into view. The venue arch opens, light sweeps across the couple’s photograph and the line joining their milestones grows down the page. Scrolling back reverses these changes. The page uses native scrolling throughout.

The 3D rose uses 42 curved petals with different widths and folded edges. Pausing motion or requesting reduced motion switches to an engraved mark and a still image of the open flower. The same artwork replaces WebGL on unsupported devices. The native controls, date, programme and travel details stay available.

Reviewed at 320, 360, 390, 768, 1024 and 1440 CSS pixels. An independent desktop and phone review found the bloom clear of the letter and the sunset readable. It flagged the regular petals and the mobile pause button’s proximity to the calendar link. Varied the curl, color and silhouette, moved the phone controls to opposite corners, and adjusted the moon to clear the 320 px crop. The sculpture remains a stylized counterpart to the photographic roses.

Impeccable found no issues in the source scan. Rendered scans at 1440 and 390 px repeated the typography findings below and flagged the inline SVG scene. Keeping it as layered vector artwork lets the sun, moon, birds, water and lights respond independently to scroll. The captures below document the earlier stationery pass.

## Design comparison

The [1440px](concepts-1440.webp) and [390px](concepts-390.webp) boards show the baseline, the chosen rose stationery and the portrait alternative from left to right. At desktop width the old text column split the second name. On mobile the pale petal mark sat below the text, with neither a date nor a venue in the first screen. The portrait composition gives most of the screen to the couple. The stationery composition makes the flowers immediately recognizable while leaving the center for complete names. The portrait introduces the story later on.

## Reference notes

- On 2 January 2027 a [GitHub repository search](https://api.github.com/search/repositories?q=wedding+invitation+floral&per_page=5) surfaced [this floral Indian wedding invitation](https://github.com/Effortless-Coder/wedding-invitation-website/blob/HEAD/index.html). Its public source places the date with the couple, uses an italic separator, and gives the countdown its own section. Here the couple and venue are visible during the opening and the timer sits with the calendar.
- [This envelope invitation](https://github.com/Madhushi-Nisansala/Wedding-Invitation/blob/HEAD/index.html), source inspected 2 January 2027, uses a separate opener and initially hidden invitation. Blush Minimal keeps the letter accessible during the animation, with a direct skip to details and a no-script link.
- In the [archived Dil Se Invite capture](../../../research/design-references/competitor-screenshots/dil-se-invite-demo-1440-initial.jpg) of [Arjun and Meera](https://dilseinvite.in/demo/arjun-meera/) the monogram, couple and entry button share a centered axis. [Invitara’s Chandan Baag](https://invitara.co.in/demo/chandan-baag/) uses a narrow stationery composition within a wide screen, visible in the [archived capture](../../../research/design-references/competitor-screenshots/invitara-co-in-demo-1440-initial.jpg). Both were captured 30 November 2026 and reviewed 2 January 2027. Here the flowers extend to the edges on desktop. On phones the arrangements move above and below the names.
- Network policy blocked general web search and several commercial stationery sites. The GitHub observations above are from public source inspection. No external art, code or recordings were imported.

## Artwork briefs

- Overhead wedding stationery in soft side light. Pink garden roses in different stages of opening, green leaves, scattered petals, fine ivory paper and a loose silk ribbon. Three separately generated arrangements keep the center clear across landscape, square and tall screens. The SVG rose between the initials draws in ink and scatters petals when opened.
- A candid waist-up portrait of a fictional adult couple laughing together. Afternoon backlight, natural skin texture, an embroidered blush lehenga and an ivory sherwani. Preserve the whole frame.
- A grassy aisle and rose arches in a seaside garden at golden hour. Chairs, palms and a glimpse of sea establish the scale and setting. This fictional image cannot be used to identify a real venue.

See the [asset registry](../../asset-library/asset-registry.json) for generation and rights notes.

## Render review

Chromium after opening, reduced motion. [320](320.webp) · [360](360.webp) · [390](390.webp) · [768](768.webp) · [1440](1440.webp) · [1920](1920.webp). Full scrolls at [390](390full.webp) and [1440](1440full.webp). The rendered invitation adds the music control, the opening monogram and a closing signature to the composition. The same name remains on one line across the tested widths.

Independent visual review confirmed the intended hierarchy and identified a guestbook contrast problem from another template's global styles. Scoped both wish text and attribution, increased small label sizes and corrected the story heading level. Adjusted the closing crop after checking the signature at 320 and 390px.

Impeccable 0.1.32 ran without hooks. The source scan returned no findings. Rendered scans at 1440 and 390px still flag introductory labels and desktop italic display type. The brief deliberately pairs a roman name with an italic ampersand and uses an italic sign-off. The remaining labels identify the occasion, travel information and the couple's story.
