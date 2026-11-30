# Current visual audit

Captured on 2026-11-30, before any redesign. The site is an Astro static build with four versioned invitation JSON fixtures, plain TypeScript interactions, shared CSS and original generated image assets. Astryx packages are present from setup, with React and React DOM as peers. The app uses no React adapter and imports no Astryx styling. Inspected project instructions, existing brand strategy and concepts, asset provenance, package metadata, and running routes before setting new workflow rules.

Playwright Chromium captured the full home page and the four demos at 1440 × 900 and 390 × 844. [Capture index](current/captures.json). Images are the live local preview. Draft comps are separate.

| Finding | Actual screenshot evidence | Design requirement |
|---|---|---|
| The hero is interchangeable with a boutique wedding template. | Desktop opens with a familiar left-copy/right-image split, small tracked eyebrow, large italic second line, decorative star and thin arched frame. The wording could sell other premium stationery and the photograph says wedding palace before the site establishes an all-celebration brand. [Desktop home](current/home-1440.jpg) | Give the homepage one concrete subject or material that communicates the studio’s work. Let that subject decide the layout. |
| The page spends the same art twice. | The palace shot appears as the framed lead and the first square catalogue tile in the next section. The mobile view presents it twice before other occasions establish an identity. [Desktop home](current/home-1440.jpg) · [Mobile home](current/home-390.jpg) | Give the opener and catalogue distinct visual jobs. Each deserves its own image or crop with a purpose. |
| The top of mobile reads as navigation before it reads as a celebration. | The header repeats the invitation CTA, two more actions stack below a long abstract promise, and the first image begins several rows down. The phone layout is a compressed desktop sequence. [Mobile home](current/home-390.jpg) | Plan the mobile first view around intent and one powerful subject. Avoid repeating the same action at nearby positions. |
| Equal units wipe out the occasion differences. | Collection images are all the same size, the labels and links are repeated, and the title wrap leaves Woodland Birthday’s action on a different baseline. The subsequent still-life/process block reuses the earlier two-column cadence. [Desktop home](current/home-1440.jpg) | Give the catalogue hierarchy and a consistent navigation rhythm without flattening all images into identical units. |
| The demos use different starting art but return to one script. | All four narrow layouts repeat the title/action/label plate, “You’re invited,” tinted logistics band, controls and story crop. The labels and theme colors do most of the differentiating. [Wedding](current/mysuru-royal-390.jpg) · [Birthday](current/woodland-birthday-390.jpg) · [Housewarming](current/nam-mane-390.jpg) · [Baby shower](current/little-moon-390.jpg) | Keep shared event information and accessibility. Future approved invitation work needs a reason for each scene and distinct relationships between story and logistics. |
| Some cinematic devices read like overlays. | The wedding’s shaded bands resemble a tint across the same still, while the Woodland layout adds an offset shadow and a translucent block across half the page. The details response is far more prominent than the narrative outcome. [Wedding](current/mysuru-royal-390.jpg) · [Birthday](current/woodland-birthday-390.jpg) | Art-direct the starting and ending states before coding. Let a material, character or film edit communicate what changes. |

The site already uses visible event dates and a direct details link. Keep those affordances. There is no evidence in these captures of fake social proof or a universal issue with contrast. No recommendation is based solely on changing typeface, color or corner radius.

## Impeccable results

Engine 0.1.32 through project Impeccable 4.12.0. All scans ran without configured ignores. [Source](current/impeccable-source.json) returned 0. The same scan over [built HTML and CSS](current/impeccable-build.json) returned 25 primary findings and 1 advisory. The source detector does pattern matching on non-HTML input. The absence of raw findings is weak for Astro markup and does not substantiate visual quality.

| Page | Desktop primary / advisory | Mobile primary / advisory | Rendered evidence |
|---|---:|---:|---|
| Homepage | 5 / 1 | 5 / 0 | [1440](current/impeccable-cdp-home-1440.json) · [390](current/impeccable-cdp-home-390.json) |
| Mysuru Royal | 5 / 1 | 5 / 0 | [1440](current/impeccable-cdp-mysuru-royal-1440.json) · [390](current/impeccable-cdp-mysuru-royal-390.json) |
| Woodland Birthday | 1 / 1 | 1 / 3 | [1440](current/impeccable-cdp-woodland-birthday-1440.json) · [390](current/impeccable-cdp-woodland-birthday-390.json) |
| Nam Mane | 2 / 1 | 2 / 0 | [1440](current/impeccable-cdp-nam-mane-1440.json) · [390](current/impeccable-cdp-nam-mane-390.json) |
| Little Moon | 1 / 0 | 1 / 1 | [1440](current/impeccable-cdp-little-moon-1440.json) · [390](current/impeccable-cdp-little-moon-390.json) |

Across both viewports the homepage scan flagged the italic display, hero eyebrow, two section kickers and cream palette. The rendered scans also flagged muted gray on colored wedding surfaces and narrow-copy stragglers on some invitation routes. The Woodland offset shadow was advisory. Treat these as signals alongside screenshots. The larger issues are composition, repetition, occasion identity and the mobile first view.

Direct URL scanning initially hit the host Chromium sandbox error. The ten rendered scans above completed via CDP against ordinary Playwright Chromium. All returned detector exit 2, which indicates findings. Their JSON files have the original evidence. [Auditor setup](../../research/skills/design-auditor-setup.md).

The current assignment stops at visual approval. New frontend code and representative-page acceptance checks are pending.
