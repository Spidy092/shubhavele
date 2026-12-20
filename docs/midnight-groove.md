# Midnight Groove

[Open the local invitation](http://localhost:4321/invitations/midnight-groove/) · [Edit the fixture](../src/templates/midnight-groove/demo.json) · [View the design evidence](../design/review/midnight-groove/README.md)

Midnight Groove is one New Year’s Eve design for a host or promoter to send in a message. It answers what the night will feel like, who is playing, when to arrive, what admission includes and how to reach the organisers. The invitation carries an offer and contact links. Bookings, guest list confirmation and payments remain with the host.

Start with `npm run dev`. Choose **New Year** in the collection or open the local link. The demo uses invented names, prices and a reserved example email address. No booking is made.

## Guest journey

The title rises as the sleeve tilts and the vinyl slides partway out. The cover gives the date, door time and city. Tap the sleeve or **Open invitation**, or press Enter on the link. The record slides clear, turns in a burst of gold light and slips behind a paper invitation. The reveal takes 1.75 seconds. It continues if the viewport changes. **Replay opening** on the ticket plays it again. Watch the local browser recordings for [phone](../design/review/midnight-groove/playback/phone.mp4) and [desktop](../design/review/midnight-groove/playback/desktop.mp4).

The cover and the invitation are separate views. Scrolling and tabbing on the cover cannot expose the rest of the invitation. **Skip to details** leads straight to the programme before or during playback. Escape completes the reveal. With reduced motion enabled, the cover stays still, **Open invitation** goes directly to the ticket and **Play opening** lets a guest choose to see the spin. **Back to the record** restores the closed cover. The original `#invitation` and `#details` links remain valid, including on refresh. With scripts disabled, native links reveal the same content, captions, player and calendar.

With motion enabled, the artist image settles into place, programme lines draw in order and the venue text rises as each section first enters view. A small firework frames the closing message. Returning to the cover resets these effects. Setting the opening duration to zero disables the automatic arrival, spin, replay and section effects.

The music button starts a local loop and stays available to pause it. Starting the video stops the loop and vice versa. Guests can read the video description without playing it. The programme marks each post-midnight track with the following date. A final message changes from a countdown to a welcome, then a thank-you at the last track. **Back to the record** returns to the opening link.

## Configure another event

Change the [JSON](../src/templates/midnight-groove/demo.json) and replace the referenced media. Retain the folder ID and version for another event using this design. The [parser](../src/templates/midnight-groove/parse.ts) runs during the build. Keep all names and dates in the data so the artwork can be reused.

| Field | Use |
| --- | --- |
| `id`, `version`, `category`, `theme`, `name`, `occasion` | Catalogue identity. Use `new-year` for both category and theme. The first item in the category supplies its filter label. |
| `host`, `title`, `scene`, `sticker` | The host, party title, occasion line and optional short sticker. The first word of the title is upright. The remainder is italic. The sticker takes the year from the last local programme time. |
| `guest`, `greeting`, `subtitle`, `description` | A named dedication or general greeting followed by the host’s note. The existing `?guest=` convention accepts plain names. Use fictional data in demos and avoid real personal information in URLs. |
| `date`, `timeZone`, `programme` | An ISO instant with an offset, venue IANA time zone, title, doors label and ordered tracks. A track has a local `HH:mm` time and label. Set `nextDay` for the following calendar day and `artist` to append the performer’s name. Use the closing time as the last track for the calendar end. |
| `city`, `venue`, `entry`, `venueNote` | City, optional approved venue, admission terms and travel instructions. Update the prose whenever prices, deadlines or conditions change. |
| `map`, `links` | Only supply an approved location. A map requires `approved: true`, an HTTPS `href` and a `label`. Links accept HTTPS or simple mailto addresses, including approved Instagram or WhatsApp links. They load only on activation. |
| `artist` | Optional name and message. Add a local `photo` and `alt` or a `film` object with local `src`, `captions`, descriptive `label` and `transcript`. The demo is a music visualiser with a fictional portrait. Replace it with a cleared greeting, its captions and transcript. |
| `sleeve`, `smallSleeve`, `soundtrack`, `art`, `socialImage` | Use square sleeve art with its subject centred. The optional small source is used through 500 px. Catalogue images under `/art/` require both `slug.webp` and `slug-small.webp`. Supply a 1200 × 630 share image or use the catalogue image. All media stays local. |
| `opening`, `style` | Use type `vinyl`, a button label and 0–2400 ms duration. The default fixture uses 1750 ms. Zero opens the note immediately on activation. Choose hexadecimal ink, paper, gold, flare and glow. Display options are `fraunces`, `serif` and `sans`. Body options are `serif` and `sans`. Check contrast after changes. |
| `sections`, `features`, `calendar` | Order or omit `artist`, `programme`, `venue` and `farewell` independently. The note retains essential logistics. Enable music, sharing and countdown separately. The countdown needs a farewell. A false calendar flag removes the link and static export. |
| `languages`, `labels` | Select one build language, `["en"]` or `["kn"]`. Supply translated content, controls, alt text and captions. Override individual UI labels from [copy.ts](../src/templates/midnight-groove/copy.ts). The Kannada strings are draft translations awaiting fluent review. |

For example, an event on 31 December in Bengaluru can start at `2026-12-31T20:00:00+05:30`. Use `Asia/Kolkata` and a track such as `{"time":"00:00","nextDay":true,"label":"Midnight toast"}`. Local times must increase. The calendar is exported in UTC. For zones that repeat a local hour during a clock change, check the generated calendar against the intended occurrence.

## Preview and publication boundaries

- **Personalise this demo** in the footer updates the live DOM, the form summary and the calendar. An edited location hides the old map. Reset or reload restores the original. Share uses the clean original link, leaving out edits, guest parameters and fragments. The local preview URL works only on the machine running it.
- **Studio** lists the same template through the [customer registry](../workers/shared/invitation-themes.mjs). Its existing [customer renderer](../workers/shared/invitations.mjs) accepts a title, host line, message, date, local time, location, uploaded cover and reorderable sections. Use a text-image section for the performer, schedule lines for the running order and a note for admission. The supplied cover fills the sleeve. Without one it draws a record symbol. The link to details moves the record using CSS and respects reduced motion.
- The Studio renderer keeps its existing script-free policy and image-only upload contract. It does not publish demo content, scripted controls, personal demo edits, audio, film or calendar downloads. The full media experience is available on the Astro route. No new backend permissions, external integrations or deployment are part of this change.

## Extend and verify

A new visual template needs its own folder, matching ID, fixture, layout and scoped styles. Reuse the time helpers, calendar builder and guest/share functions. Use a custom parser when the event contract differs. The existing catalogue and route discover the folder. Add its ID to the catalogue order and customer registry, then extend the matching tests. Do not register a second design just to change hosts or dates.

Run `npm run check`, `npm run build`, `npm test -- tests/midnight-groove.spec.ts`, `npm run test:customer` and `npm run test:customer:browser`. Set `CROSS_BROWSER=1` with the Playwright engines installed. Verify 320 px first, then landscape, tablet and desktop. Confirm image crops, playback and the actual share card in WhatsApp before launch. Obtain host approval of location, entry, contact and dates, fluent approval of every language, and rights for all media. Record replacements in the [asset registry](../design/asset-library/asset-registry.json).
