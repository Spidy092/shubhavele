# Per-template invitation layouts

Each catalogue invitation lives in `src/templates/<id>/`.
Its layout owns the section order, markup, palette, and opening. The
shared client provides reusable guest interactions.

## How dispatch works

`src/templates/shared/catalogue.ts` finds `demo.json` files, validates
them with Zod, and checks that each template ID matches its folder.
The homepage, sitemap, and calendar endpoints use the same catalogue.

`src/pages/invitations/[id].astro` finds the matching `Invitation.astro`
in that folder and passes the validated demo as its `template` prop.
A missing component fails the build. The standalone Vikram & Kavya
preview lives under `src/templates/previews/` and is routed separately.

## File conventions

| Piece | Location |
|---|---|
| Fictional sample data | `src/templates/<id>/demo.json` |
| Optional template-specific validation | `parse.ts` exporting `parseDemo(input: unknown)` |
| Page component | `src/templates/<id>/Invitation.astro` |
| Template CSS | `styles.css` in the same folder, imported by the page |
| Dedicated browser behavior | An optional `opening.ts` or code in the page's script |
| Supporting components and imported artwork | Inside the template folder |
| Shared validation, formatting, interactions, and calendar code | `src/templates/shared/` |
| Published images, fonts, and sound | `public/`, where their existing URLs are preserved |

Keep names, dates, venues, schedules, and story text in the demo data when
the host should be able to edit them. The schema is in
`src/templates/shared/schema.ts`.

## Editing Bengaluru in Bloom

Use [demo.json](../src/templates/bengaluru-in-bloom/demo.json) for the two `partners`, family lines, city, invitation text, optional `note`, feature flags and `events`. Set `ceremonyId` to one event's unique ID. Each event has an ISO timestamp with an offset and a display time zone. Only include `directionsQuery` with host approval.

[parseDemo](../src/templates/bengaluru-in-bloom/parse.ts) validates the record, sorts functions by start time and derives the couple's title, ceremony time and venue. A future backend adapter can pass the same shape to this function. The current build reads fictional local data and generates one calendar file per function.

The gate seal takes both initials from `partners`. Each event can choose an `illustration` of `lanterns`, `coffee`, `flowers` or `leaf`. Events without a selection use flowers. Guests can activate the seal or scroll through the gates. The skip link leads straight to the programme. With reduced motion the invitation goes directly to the chosen section.

Optional photos use `gallery` entries such as `{"src":"/art/bengaluru-in-bloom-walk.webp","alt":"The couple walking beneath rain trees"}`. An optional `assets.couple` image comes first in the list. The template places photos in the story, programme and farewell in order. If there is no story, the first photo goes into the programme. Extra photos appear beside event details. Guests can enlarge a photo and move between photos by touch, keyboard or buttons. Each print links to its image with scripting disabled. An empty list without a couple image renders the invitation without any photo placeholders.

Photo selection belongs in the purchase flow. The local demo reads its WebP assets from `/art/`. Keep only fictional assets in that public directory. Real photos require an invitation-specific media source from the purchase backend and corresponding validation for its delivery paths.

## The shared client contract (`src/templates/shared/invitation-client.ts`)

Layouts using the shared client call `wireInvitation(root)` from its own `<script>` with the
page root (`[data-invitation]`). The client is driven entirely by
`data-*` attributes — a layout gets the shared behaviours by rendering the
attributes, and restyles them freely. Do not re-implement these behaviours
in per-template scripts.

| Behaviour | Required markup (attributes) | Notes |
|---|---|---|
| Opening | Root: `data-invitation data-wedding data-date="<iso>" data-duration="<ms>"`; open button `[data-open]`; scene `[data-scene="<opening.type>"]`; skip link `[data-skip]`; replay button `[data-replay]` | Clicking `[data-open]` adds `.opened` to the scene and renames the button to "View event details"; a second click scrolls to `#details` and focuses `#details-title`. The scene's `.opened` / `.skipped` / `.flipped` classes are the layout's CSS hooks. Keep a keyboard path and a reduced-motion path for every opening. |
| Flip (card back) | Button `[data-flip]` + `[data-scene-back]` inside the scene | Toggles `.flipped` on the scene and `aria-pressed` on the button. |
| Music | `<audio data-audio src="/audio/studio-chimes.wav" preload="none" loop>` + one or more `[data-music]` buttons | Buttons toggle play/pause and sync `aria-pressed`. Audio only starts from a user gesture. |
| Share | `[data-share]` | Uses `navigator.share` with a clipboard fallback; writes status to `[data-status]`. |
| Countdown (text) | `[data-countdown]` | Text is set to "N days and M hours to go" / "The event date has passed." and unhidden. |
| Countdown (tiles) | `[data-cd-days]`, `[data-cd-hours]`, `[data-cd-mins]`, `[data-cd-secs]` | Zero-padded values, kept in sync with the same remaining time. Ticks every second while a `[data-cd-secs]` tile is present, otherwise every 15 s. |
| Day-of banner | `[data-dayof-banner]` + `[data-dayof-text]` | Text becomes "Today is the day…" on the event day (Asia/Kolkata), otherwise "Save the date — <full date>". |
| Guest greeting | `[data-guest-name]` inside `[data-guest-panel]` | Filled from `?guest=` (letters/spaces/apostrophes/hyphens only, max 60 chars; anything else → "Guest"). |
| Language toggle | `[data-lang-toggle]` with `[data-lang-btn="en"]` / `[data-lang-btn="kn"]`; translatable nodes carry `data-en` + `data-kn` | Clicking a button swaps every `[data-en][data-kn]` node's text and `lang`. |
| Per-function RSVP | `<form data-rsvp>`; per schedule entry a `[data-rsvp-row]` with checkbox `[data-rsvp-attend]` (value = schedule label), guests `<select data-rsvp-guests>`; meal radios `name="meal"`; status `[data-rsvp-status]` | Submit is local only (no network). Status text is "Thank you — RSVP noted for … Meal preference: … (Demo only, nothing stored or sent.)". Keep the per-function rows and the meal radios — tests assert them. |
| Wishes wall | `<ul data-wishes-list>` + `<form data-wish-form>` with `author` / `message` fields + `[data-wish-status]` | Submitted wishes are appended as `<li class="wish-card">` (local only). |
| Blessing | `[data-blessing]` with `[data-petals]` and `[data-bless]` | Button writes a thank-you to `[data-blessing-status]` and showers petals (skipped under reduced motion). |
| Gift QR | Section `#gift-qr` with the decorative display-only QR | **Display only, no real payment.** No `upi://`, no UPI ID, phone number or `@` handle anywhere in the section's text or HTML. |
| Edit preview | `<details data-edit-panel>` + `<form data-edit>` with inputs `name="title"`, `name="date"` (datetime-local), `name="venue"`, `name="description"`; live preview nodes `[data-preview-title]`, `[data-preview-date]`, `[data-preview-venue]`; page nodes `[data-event-title]`, `[data-event-date]`, `[data-event-description]`, `[data-event-venue]`; `[data-calendar]` link + `[data-directions]` link + `[data-edit-status]` | For weddings the form also live-updates on `input`. Editing rebuilds the `.ics` download URL and the directions link from the edited values. Keep the event date/time and venue readable without scripting. |
| Scratch reveal (opening) | Only for `opening.type === 'envelope'` in the legacy shell | Per-template layouts implement their own scratch sections in their own script (see emerald-arch). The shared client does not own section-level scratch cards. |
| Scratch-to-reveal (section) | `[data-scratch-card]` wrapper with `data-scratch-label`, `data-scratch-sublabel`, `data-scratch-colors` (comma list), `data-scratch-ink`, `data-scratch-accent`, `data-scratch-threshold` (default 42), `data-scratch-revealed-text`; inside it the hidden content `[data-scratch-under]`, a `<canvas data-scratch-canvas>`, optional `[data-scratch-progress]`, `[data-scratch-hint]` and a `<button data-scratch-reveal>` | One shared engine in `src/templates/shared/invitation-client.ts` (`wireScratchCards`, called from `wireInvitation`): paints the foil (gradient + hatch + label), erases under pointer drag (~28px brush), updates progress, finishes at threshold (adds `.done` to canvas and card, sets hint text, hides the Reveal button, dispatches a bubbling `shubhavele:scratch-revealed` event layouts can listen for, e.g. for a burst). Reduced motion finishes immediately with no foil. No JS: the canvas, Reveal button, rail and hint are hidden via `html:not(.js)` CSS in each layout's own file, so the content is simply visible. The Reveal button is the keyboard/tap alternative. Emerald-arch was migrated to this engine (same section, button text and hint behaviour); every template now renders one scratch card in its own palette. |
| Tap-to-reveal | `<button data-tap-reveal aria-expanded="false" aria-controls="<target-id>" data-label-open="…" data-label-close="…">` (rendered `hidden`, unhidden by the client) + target `[data-reveal-target]` inside a `[data-reveal]` wrapper | Shared engine (`wireTapReveals`): toggles `aria-expanded`, the button label and the target's `hidden` attribute + `.revealed` classes. Keyboard-reachable (real button). No JS: the button stays hidden and the target stays visible, so the content is readable without scripting. Reduced motion: layouts show the final state with no transition. All templates except emerald-arch (which already has lightbox + tilt + burst) render one tap-to-reveal; see the interactions-polish entry in `docs/PROJECT-STATUS.md` for the per-template list. |

What the client deliberately does **not** do, so layouts must do it
themselves in their own `<script>` (scoped to the layout root):

- Section-level interactions beyond the two shared engines above
  (scratch-to-reveal and tap-to-reveal): petal rain, tilt cards, lightbox,
  scroll-reveal, bursts.
- Anything that needs the layout's own palette or geometry.

Per-template scripts must respect `prefers-reduced-motion` and must not
hide content from the no-JS render: scroll-reveal hidden states apply only
under a `js` class on `<html>` (set by a tiny inline script at the top of
the layout), and all event details remain in the DOM without scripting.

### Do not set `data-wedding-scene` on a per-template root

The legacy shell sets `data-wedding-scene` so the client can run the
three.js wedding-motion chunk over the shared scene. Per-template layouts
have their own opening choreography, so they omit `data-wedding-scene`;
the client then skips the motion-chunk import and the gesture wiring, and
the opening is driven purely by `[data-open]` + the `.opened` class.
(Emerald-arch and temple-doors both omit it.)

### Keep `data-wedding` on non-wedding per-template roots

`data-wedding-scene` stays omitted (above), but `data-wedding` itself must
stay on every per-template root — including the non-wedding layouts
(`woodland-birthday`, `nam-mane`, `little-moon`). The shared client gates
several behaviours behind `root.hasAttribute('data-wedding')`
(`src/templates/shared/invitation-client.ts`, `isWedding`): the `?guest=` personalised
greeting, the EN/KN language toggle, the wishes wall, the per-function
RSVP status wiring, the live edit-preview `input` handler, opening music
autostart, and the reduced-motion / `pagehide` cleanup of opening motion.
Without `data-wedding` those behaviours silently do nothing even when the
layout renders their markup. `data-wedding` does **not** re-enable the
three.js motion chunk — that is gated separately by
`data-wedding-scene`, which per-template layouts omit. So: non-wedding
layouts carry `data-wedding` and omit `data-wedding-scene`.

## Per-template CSS conventions

- Import `./styles.css` from the layout component. Keep the palette,
  responsive rules, and reduced-motion styles for that design in its folder.
- Namespace every class with the layout slug (`ea-…`, `td-…`) so a future
  shared stylesheet can never collide with it.
- Fonts come from the local Fontsource packages already wired in
  `src/layouts/Base.astro` (Cormorant Garamond Variable incl. italic for
  display, DM Sans Variable for body, Noto Sans Kannada for Kannada). Do
  not add external font links — invitation pages must render offline.
- Design and test at 320px first, then expand. No horizontal overflow at
  320/360/390/768/1440 (Playwright asserts this for every route).
- Every opening, animation and canvas effect needs a
  `@media (prefers-reduced-motion: reduce)` path that shows the final state
  with no motion. Focus must stay visible (`:focus-visible` from base.css).

## Per-template art conventions

- Original procedural SVG only (no competitor art, no stock photos, no
  real people's photos). Author the SVG in
  `scripts/generate-premium-art.mjs` as a `build<Name>Svg()` function in the
  style of the existing builders (1012×1012 viewBox, flat vector shapes,
  on-palette), add it to `specs`, and run `node scripts/generate-premium-art.mjs`.
  It emits `<id>.webp` (506×506) and `<id>-small.webp` (380×380) into
  `public/art/`.
- A template's hero art keeps its existing `<id>.webp` file; give each
  template its own gallery and story art — never reuse `details.webp`,
  `pavilion.webp` or `story-wedding.webp` across templates.
- Record provenance in `design/asset-library/asset-registry.json`:
  `asset`, `createdOn`, `source` ("Original procedural SVG authored in
  scripts/generate-premium-art.mjs, rendered locally with sharp"),
  `creator`, `method`, `rights` ("Fictional demo artwork; original
  procedural art, no third-party source.").
- Art direction (subject, crop, medium, emotional intent) goes in the
  builder function's comment. Alt text lives in the template JSON.

## How to add a template

1. Create `src/templates/<id>/demo.json` with a matching ID, a
   category, and fictional event details.
2. Add `Invitation.astro` and `styles.css` to the same folder. Add local
   components or an opening script when the design needs them.
3. Record new artwork, fonts, and sound in the asset registry.
4. Run `npm run check`, `npm run build`, and `npm test`. Verify the new
   invitation, its keyboard and reduced-motion paths, and its event
   details with JavaScript disabled.

No dispatcher change is needed to add a catalogue template.

## Design history

- `emerald-arch` (Phase 1, 2026-12-02): deep emerald/gold/marigold;
  splitting-panel cover with lanterns, arch-framed hero, ticker marquee,
  arch countdown tiles, scratch-to-reveal dates, story timeline rail,
  events grid, venue, gallery + lightbox, wishes wall, per-function RSVP.
  Faithful to the Emerald Arch web artifact
  (`~/workspace/shubhavele-rebuild/emerald-artifact-structure.html`).
- `temple-doors` (Phase 1, 2026-12-02): warm sandstone/terracotta/gold;
  doors-parting opening, story-first order (story → venue → celebrations
  → countdown band → gallery → RSVP → wishes), carved-door motifs.
- Phase 2 (2026-12-02) added layouts for the other 11 templates — every
  template now has its own layout; none renders through the legacy shell
  any more. `mysuru-royal`, `lotus-lights`, `mallige-morning`,
  `marigold-courtyard`, `petal-post`, `silk-and-kolam`, `sealed-in-gold`,
  `peacock-hall-3d` (weddings) plus `woodland-birthday` (birthday),
  `nam-mane` (housewarming) and `little-moon` (baby shower). The three
  non-wedding layouts carry `data-wedding` and omit `data-wedding-scene`
  (see the client contract above). Per-template details and verification
  evidence are in `docs/PROJECT-STATUS.md` (Phase 2 entry).
- `naadu` (2026-12-02, 14th template): storybook Kerala village journey
  modelled on the InviteTale "Naadu" demo with new fictional content
  (Anand Menon & Divya Pillai, #AnandWedsDivya, Vellavoor) and original
  procedural art — ticket-punch opening, orange-road street scene,
  families board, KSRTC-style bus date reveal via the shared tap-to-reveal
  engine (bell cord), polaroid gallery + lightbox with prev/next/counter,
  four yellow signboard event cards, hour-by-hour programme, countdown +
  visible "Sip the chai" steam, ticket-stub scratch card, "BEFORE YOU
  COME" board, sunset closing, wishes wall. No RSVP form and no gift QR
  (the demo has neither; the closing line says presence is the only gift).
  See the naadu entry in `docs/PROJECT-STATUS.md`.
