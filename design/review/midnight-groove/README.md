# Midnight Groove · local review, 20 December 2026

[Watch on phone](playback/phone.mp4) · [Watch on desktop](playback/desktop.mp4) · [Open the local invitation](http://localhost:4321/invitations/midnight-groove/) · [Customise the event](../../../docs/midnight-groove.md) · [See the test results](playback/README.md)

The [playback review](playback/README.md) covers the moving sleeve, quick taps, replay, section motion and current checks. The [earlier record opening](record-opening/README.md), [first checks](checks.md) and initial studies below are preserved for comparison.

## The invitation

The supplied conversation describes a promoter sending a richer alternative to a New Year flyer. The guest needs a reason to come, an introduction to the performer, the running order, venue, admission terms, offer and a direct way to ask the host a question. The host handles reservations, payments and guest lists separately. The private messages, sender names, screenshots and contact details stay out of the project.

I chose a rooftop vinyl night in Bengaluru. The fictional Side B Social invites guests to supper and a DJ set on 31 December 2026. The first song of 2027 is the emotional centre. A named note, a playable excerpt and a calendar entry that crosses midnight make the invitation useful on a second visit.

The existing House Lights homepage and raster logo retain their prior approval scope. The record sleeve is a new local direction developed under the owner's request to proceed independently. The studies were presented before editing the application. Founder selection, host and language review, media clearance and physical-device acceptance remain open. No release or public score is implied.

## Direct observations

- On 2026-12-20 the [Shubhavele collection](https://shubhavele.life/#collection) showed 28 invitations with artwork above the title and demo link, plus occasion filters. Compare [the original phone view](baseline/home-320.jpg) and [desktop](baseline/home-1440.jpg) with [the new filter at 320 px](renders/catalogue-320.jpg).
- On 2026-12-20 [Bengaluru in Bloom](https://shubhavele.life/invitations/bengaluru-in-bloom/) showed an illustrated opening with the date, explicit invitation and skip links, and a separate audio control. See the [phone](baseline/bloom-320.jpg) and [desktop](baseline/bloom-1440.jpg) captures. This informed the controls and hierarchy. The record art is original to the new direction.

## Composition and motion

The brief for the square sleeve was a vivid orange and red screenprint, with a tiled mirror ball over a rooftop, palms and a city silhouette lit by fireworks. The artist brief called for a fictional adult DJ at the decks, warm direct flash, glints of gold, and a purple evening sky with distant lights in a 3:2 frame. The [asset register](../../asset-library/asset-registry.json) records the generated art, type licences, original music and exports.

The record, light glint, die-cut year sticker and lettering occupy separate layers. The sleeve can change without repainting the title, year, city or date. The phone stacks them vertically and the desktop places the invitation beside the record. The footer retains the supplied Shubhavele logo.

| Browser size | Study | Finished cover | What to check |
| --- | --- | --- | --- |
| 320 × 568 | [Study](comps/320.jpg) | [Render](renders/cover-320.jpg) | Date, city and both actions fit with room for the year sticker |
| 360 × 780 | [Study](comps/360.jpg) | [Render](renders/cover-360.jpg) | Clear separation of the two title lines and sleeve |
| 390 × 844 | [Study](comps/390.jpg) | [Render](renders/cover-390.jpg) | Centered artwork, tools separate from the host |
| 768 × 1024 | [Study](comps/768.jpg) | [Render](renders/cover-768.jpg) | Larger sleeve, vertical rhythm and reachable controls |
| 1440 × 900 | [Study](comps/1440.jpg) | [Render](renders/cover-1440.jpg) | Left aligned lettering and actions balanced against the record |
| 844 × 390 | [First render](initial/cover-844.jpg) | [Render](renders/cover-844.jpg) | Landscape crop, year, date and skip link |

The [original 900 ms opening](walkthrough.mp4) let guests scroll straight past the sleeve. The revised design requires a deliberate action on the cover and uses a 1750 ms record pull, spin and landing behind the note. Reduced motion and native links remain available.

The artist preview is a 12-second music visualiser made with a fictional portrait and the opening bars of an original 120 BPM loop. It has captions and a text alternative. A real host can replace it with a cleared artist greeting. Both sound sources require a guest action. The amber programme distinguishes the next day's tracks. The closing message changes at doors and after the last song. **Back to the record** returns to the cover.

| State | Phone | Desktop |
| --- | --- | --- |
| Record in motion | [390](renders/opening-390.jpg) | [1440](renders/opening-1440.jpg) |
| Letter after opening | [390](renders/invitation-390.jpg) | [1440](renders/invitation-1440.jpg) |
| All sections | [320](renders/page-320.jpg) · [390](renders/page-390.jpg) | [1440](renders/page-1440.jpg) |
| Local personalisation | [390](renders/editor-390.jpg) | [1440](renders/editor-1440.jpg) |
| Studio's separate script-free renderer | [390](renders/customer-390.jpg) | [1440](renders/customer-1440.jpg) |

An [alternate Kannada fixture at 320 px](renders/kn-320.jpg) exercises reordered sections, optional content and an approved test link. This is a temporary build of the same template. The copy still needs fluent review.

## Independent design review

The reviewer compared the studies with the browser captures, including composition, hierarchy, artwork, motion and mobile layout. In the [first landscape pass](initial/cover-844.jpg) the year and the skip link fell outside the view. The compact two-column layout now sizes the sleeve against available height. The [initial desktop pull](initial/opening-1440.jpg) crossed the last letter of the title. The heading now stays above the departing sleeve. The host note asks guests to confirm entry without implying a reservation. The countdown uses singular units when needed.

The follow-up review found the narrower layout and title legible. It flagged a loading indicator on the [initial 320 px poster](initial/page-320.jpg). The [revised player](renders/page-320.jpg) now shows a single play action and exposes native controls on activation. Native controls remain available without scripting. The music button keeps its original horizontal position on activation.

Impeccable ran locally with hooks disabled. The [source report](renders/scan-source.json) was clear. The [390 px](renders/scan-390.json) and [1440 px](renders/scan-1440.json) render reports flag visual choices retained after inspection. Fraunces italics draw on printed record lettering. The tracked occasion names the holiday before the guest opens anything. The cream sheet is the note, the gold hard edge frames the portrait, and the polygon cuts the year sticker. Low radial light and repeating rings suggest a stage and the grooves of the disc.

## Files and integration

| Area | Changes |
| --- | --- |
| [New template](../../../src/templates/midnight-groove/) | `demo.json`, `parse.ts`, `time.ts` and `copy.ts` define and validate the event. `Invitation.astro`, `Record.astro`, `Vinyl.astro`, `Burst.astro` and `Editor.astro` render it. `styles.css`, `opening.ts` and `client.ts` own presentation, motion and controls. `assets/` contains grain, fonts and their licence. |
| [Guest media](../../../public/media/midnight-groove/) | Two sleeve sizes, portrait, MP3 loop, MP4 preview, WebVTT captions and a 1200 × 630 [social preview](../../../public/media/midnight-groove/social.jpg). The [catalogue art](../../../public/art/midnight-groove.webp) has a [small version](../../../public/art/midnight-groove-small.webp). |
| [Shared code](../../../src/templates/shared/) | `catalogue.ts` and `schema.ts` register the category and opening. `guest.ts` factors out name handling and clean demo sharing from `invitation-client.ts`. `ics.ts` and `src/pages/invitations/[id].ics.ts` support the overnight end, city and optional export. The existing invitation route discovers the folder. |
| [Site](../../../src/) | `pages/index.astro` updates the collection description. `layouts/Base.astro` accepts language, skip text and a font preload. `components/BrandLogo.astro` supports lazy loading. Existing defaults remain. |
| [Studio](../../../workers/shared/) | `invitation-themes.mjs` and `invitations.mjs` register the draft theme and style the uploaded jacket, fallback symbol and details link. Studio retains its script-free, image-only publication contract. The full player, soundtrack and calendar belong to the Astro route. |
| [Tests](../../../tests/) | New `midnight-groove.spec.ts`. Updated `carousel.spec.ts`, `invitations.spec.ts`, `live-catalogue-parity.spec.ts`, `no-rsvp.spec.ts`, `customer-invitations.test.mjs` and `customer-renderer-browser.mjs` cover registration and the customer renderer. |
| Documentation | Root README, [customisation guide](../../../docs/midnight-groove.md), [project status](../../../docs/PROJECT-STATUS.md), asset register and this review directory. |
