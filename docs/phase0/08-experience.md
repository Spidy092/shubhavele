# 08 · Journeys and UI contracts

Use the repository DESIGN.md and existing design approval process. Preserve the approved raster logo, supplied assets, editable DOM text, original template differences and motion alternatives. No new visual direction is approved here.

| Screen | Primary action and states | Acceptance check |
|---|---|---|
| Catalogue and demo | Filter by supported occasion and available features. Recover gracefully from zero results. Identify samples and available controls. | Non-JS readable details. No price claim without an offer. |
| Personal authoring | Select, edit temporary content, preview, verify and claim. Show local-only warning, saving, unsaved, retry and conflict. | Cancel sign-in, retry and switch identity without losing or leaking content. |
| Customer dashboard | Own drafts, preview allowance, purchases, publication, expiry, correction and renewal | No studio roles from registration. Explain pending payment before retry. |
| Studio dashboard | Today’s bookings, assigned projects, briefs, proofs, publishing, media, team, allowances and unresolved work | Studio switch clears scoped lists, object URLs, drafts and role-specific navigation. |
| Client portal | Brief, decline, suggest, request changes, approve and retrieve delivery | Exact version visible. No wholesale fees, private notes or unrelated projects. |
| Event console | Clear studio, date and function banner, source heartbeat, verified count, pending, search readiness and exception report | Confirm mode cost and consequences. Distinguish unknown total from empty queue. |
| Guest | Event entry, grant, choice of manual route or selfie, no-match, refresh, private download and report | Camera denial, low memory, WhatsApp browser, inaccessible downloads and expired links all have recovery copy. |
| Operator | Case search, plans, storage, budget, entitlement, grants, complaints and audit | Explain affected scope before an irreversible operation. Require current authority. |

Shared components include a labeled workspace picker, status badge with text, unsaved-change banner, version comparison, accessible sortable list, media progress item, release confirmation, empty-state recovery and permission denial. Support keyboard focus, visible errors tied to controls, screen-reader announcements, reduced motion, user-initiated sound and graceful asset failure. Preserve Unicode. Review language and ceremonial wording with fluent speakers and host. No fabricated guest counts, availability or reviews.

Test 320 first, then 360, 390, 768 and 1440 CSS pixels. Verify portrait, landscape, long names, missing dates, multiple functions and time-zone conversion. Record reference and candidate screenshots at the same viewport and exact revision. Capture a static fallback and critical animation frames. Get independent design review before external scoring.

## Owner-approved product quality gate (UX-01)

The owner has explicitly required professional UI/UX across all actual application surfaces, not only invitation artwork. Apply the [UX-01 release acceptance supplement](requirements/professional-ui-ux-v1.md) in addition to the table above and existing design process. Check brand colour/contrast, typography, alignment, coherent components and role-aware navigation; real loading/empty/error/recovery states; five-width screenshots and actual end-to-end interactions; intentional motion/reduced motion; competitor evidence and independent rendered review. Do not substitute Founder QA, dummy data or a prototype for the real product. Record scope-specific evidence, remaining blockers and exact tested revision before handoff. UX-01 is separately tracked; baseline requirement and scenario counts are unchanged.
