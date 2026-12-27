# Customer workspace review · 27 December 2026

Tested Customer source 23f1fc2db331716bd4d3fb8d88ff1bf8063d4be9. PR base 4bfd20ae5289e9dd9631d30430b9c9d97c09bfff adds only separate Admin review and marketing reporting files. Owner approved Mysuru Royal as the representative direction. [Desktop concept](approved-Editor.webp) · [Mobile concept](approved-Mobile.webp).

## What changed

The dashboard shows saved drafts and a design picker using the template IDs already offered to this account. Picking a tile changes the existing select control. Only the separate submit action may begin a draft. Missing catalogue matches use text. The signed-out entry links to the local Naadu trial only on an ordinary sign-in visit. The Naadu text preview action follows the core fields. The registration, password and trial restrictions remain.

The first editor pass left the dashboard above the fold, with a sticky Save strip across the form. The revised pass focuses the editor and puts Save beside the actual private preview link. Independent review cleared that layout for expansion. The subsequent modern dashboard, typography and collection refinements still require SW review. The invitation itself retains editorial type. Wording is mirrored locally from the ordinary form and cleared on a scope mask, unavailable draft or sign-out. The contact names remain one field. Neither names nor event times are parsed into fictional fields. No artwork is assigned by guessing the occasion.

## Visual evidence

Fictional signed-in fixture with real compiled page and scripts, intercepted HTTP responses. Left is the baseline. Right is the candidate. The picker fixture was expanded to six designs for the candidate. The comparisons show layout and controls, not actual inventory or account entitlements.

| Surface | Desktop | Mobile |
|---|---|---|
| Dashboard | [1440](dashboard-1440.webp) | [390](dashboard-390.webp) |
| Owner editor | [1440](editor-1440.webp) | [390](editor-390.webp) |

## Integration notes

- Preserve #draft-form, #save-state, #private-preview and #private-preview-feedback. The preview controls move from the sharing panel into the form. The existing handler still owns validation, save acknowledgement and new-tab navigation. The publish link goes to #sharing-title. The new .customer-proof is a wording aid, not a rendering of media, sections or the public page. Formal drafts suppress it.
- Actual app controls retain the existing data model. New #customer-trial, #customer-designs, .customer-options and .design-filters use existing entries. No change to Studio, Super Admin, service permissions, dependencies, commerce, real accounts or release configuration.
- Coordinate overlapping long-running work in #111. Check #316, #321, #323 and #326 and the older #121, #139, #147, #134 and #123 before integration. Preserve newer behavior. The app-only visual changes do not approve merging any older candidate.

## Verification boundary

Local dependency subset fetched from the pinned GitHub source. npm ci used the locked packages with lifecycle scripts off. The default Astro build covered four routes in this checkout. Astro check reported zero errors, zero warnings and eight hints. The separate Phase 0 quick run used retrieved test dependencies, registers, migrations and evidence. It passed the structural checks, 12 Python and 119 Node tests. Run full-tree CI again before acceptance.

After npm run build, run npx playwright test tests/customer-entry-design.spec.ts tests/customer-owner-design.spec.ts. Chromium passed 21 tests with fictional local interception. Widths 320, 360, 390, 768 and 1440 included the ordinary owner flow and the signed-out flow. Sign-in validation, recovery, guest text preview and return were exercised with normal and doubled root font. Additional checks include retry at doubled root text on 320, save before preview, unknown artwork, keyboard interaction, sign-out cleanup and selection without a write. The sandboxed iframe was not text-resized. The baseline ran 16 applicable cases. No production sessions were used.

Rendered axe sample found no violations in the selected WCAG tags on dashboard and editor at 320 with doubled root text and 390/1440 with normal text. The Impeccable source detector flags the two dynamically populated illustration slots. The rendered detector flags the intentional invitation sheet inside the stage. The known artwork test checks actual decoding. The unknown-template test checks for no borrowed image. None of these checks establish WCAG compliance.

## Still open

Independent review on the PR revision, a full checkout build, alternate browsers and physical devices, real screen-reader testing, localized text, backend-bound owner and session transitions, formal and conflict workflows, permission and gating scenarios. Public discovery, Save the Date, guest management, commercial states and capability-dependent tools have not received full end-to-end design acceptance. See the [screen register](../../phase0/design-readiness/03-screens.csv). No release requested.
