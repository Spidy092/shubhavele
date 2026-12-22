# Remaining evidence: customer builder and independent QA

Source review pin for these source audits: `83fb1141b7773266be9fa4cd4661d8e5d1b1b1bd`. Cited source or existing runs establish scoped local implementation only. These inspections do not execute formal scenarios, create a new launch approval, or certify all templates.

## REQ-001

Pinned source: `src/pages/index.astro:125-147,252-280`. Additional scoped evidence: `tests/live-catalogue-parity.spec.ts:19-30;docs/phase0/evidence/2026-12-22-catalogue-checkout-browser.md:5-13`.

Occasion results and one locally routed Naadu design are evidenced; add supported style/script/availability facets and visible empty recovery, then map published-compatible catalogue under D02/D03.

## REQ-002

Pinned source: `src/pages/product-readiness/index.astro:19-22`. Additional scoped evidence: `src/pages/index.astro:134-145;src/studio/guest-entry.mjs:1-2;docs/phase0/proposals/template-manifest-v1.mjs:64-72`.

Catalogue separates demo from the Naadu-only Customize path and a test-release availability notice. No complete pinned controls/offer details or proof of private studio price isolation; reconcile REQ-004/040 and D04/D05/D11/D12.

## REQ-003

Pinned source: `src/pages/invitations/[id].astro:10-26`. Additional scoped evidence: `docs/phase0/evidence/2026-12-22-catalogue-checkout-browser.md:5-13;workers/shared/invitations.mjs:429-450`.

Interactive demo dispatch is per Astro template, separate from the customer renderer. Local mobile Naadu demo flow made no writes before claiming; do not generalize parity, sample labeling or write isolation to the full customer catalogue without testing REQ-004/007.

## REQ-004

Pinned source: `tests/template-manifest-proposal.test.mjs:15-76`. Additional scoped evidence: `src/templates/shared/schema.ts:11-77;docs/phase0/proposals/template-manifest-v1.mjs:64-73;public/app/studio.js:6-13`.

Zod demo schema and two fail-closed observations exist; docs proposal does not authorize runtime controls, languages or rights. Build one enforced versioned per-design manifest supplying editor, details and server validation.

## REQ-006

Pinned source: `tests/template-version.test.mjs:11-49`. Additional scoped evidence: `workers/application/template-version.mjs:10-40;workers/application/index.mjs:29;src/templates/shared/catalogue.ts:57+`.

Existing pinned reads fail closed and protect prior v1 bytes, but no draft/published/retired catalogue workflow or grandfathered edits. Define valid retirement and rollback policy under REQ-005/D09 before hiding selections.

## REQ-007

Pinned source: `workers/application/index.mjs:48-53,352-369`. Additional scoped evidence: `workers/shared/invitations.mjs:88-166,429-450;tests/studio-section-duplicate.spec.ts:57-92;tests/owner-editor-deep-links.browser.test.mjs:20+`.

Owner-scoped JSON and ordered editable sections render independently of template code; fixed template palette is not independent saved styling. Add explicit per-site style data and two-site no-cross-render fixture under REQ-004.

## REQ-008

Pinned source: `workers/shared/invitation-themes.mjs:2-34`. Additional scoped evidence: `src/pages/app/index.astro:165-169;tests/customer-invitations.test.mjs:31-50,160+;tests/woodland-birthday-parity.test.mjs:46-69`.

Birthday/housewarming/baby-shower registry and neutral customer authoring field exist; structured ceremonies are only Naadu, and category-specific optional roles/edit controls plus non-wedding authored-to-guest evidence remain under REQ-007/D02.

## REQ-010

Pinned source: `tests/template-version.test.mjs:11-49`. Additional scoped evidence: `workers/application/template-comparison.mjs:6-26;docs/phase0/evidence/2026-12-22-woodland-private-frozen-study.md:5-16`.

Fail-closed pin lookup, one comparison, and private frozen studies protect data but do not migrate or roll back an applied schema. Establish reversible mapping, retained omitted values and pinned old behavior under REQ-005/007/D09.

## REQ-039

Pinned source: `design/asset-library/asset-registry.json:3-32`. Additional scoped evidence: `tests/template-manifest-proposal.test.mjs:15-47;docs/phase0/evidence/2026-12-22-print-release-boundary.md:14-21`.

Scoped provenance and licence notes are explicit, including demo-only limitations; no enforced per-asset rights gate or authorization for commercial/Studio/client reuse. Confirm source clearances and REQ-060/D09/D10/D12 before deliveries.

## REQ-060

Pinned source: `workers/application/template-version.mjs:10-40`. Additional scoped evidence: `docs/phase0/proposals/template-manifest-v1.mjs:64-72;tests/template-version.test.mjs:11-49;studio-source/service/README.md:24-36`.

Static pins and Studio activation operator are not platform/global release permissions; no authorized template validation→release/retirement dashboard or action-level denial proof. Design REQ-004/005/006 plus D09/D10 before any public action.

## REQ-086

Pinned source: `tests/customer-invitations.test.mjs:31-51,74-99`. Additional scoped evidence: `workers/application/index.mjs:78-84,346-353;workers/shared/invitations.mjs:142-173;tests/woodland-birthday-parity.test.mjs:46-69`.

New customer drafts are blank and canonical output uses owner data; no required approval/replacement gate for imported demo/sample facts, captions or contact values. Add explicit provenance/omission checks with REQ-011/066 and approved D02/D03 labels.

## DEV-01

Naadu local text/ceremonies, in-tab sample photo previews that are not carried into the account claim and verified idempotent claim boundaries are exercised locally in separate harnesses. Current independent late-quota check: prior saved bytes survive, later edit is only in preview, account action stays disabled and reload returns prior save; the late error does not explicitly explain that refresh restores the earlier version.

Evidence: `src/studio/guest-naadu.js; tests/guest-storage-warning.spec.ts; tests/local-claim.test.mjs; tests/guest-local-images.chromium.mjs; docs/phase0/evidence/2026-12-22-guest-preview-without-browser-storage.md`.

Next: After REQ-025/D16, verify cancel/sign-back, different account, exact one claim and reload behavior with hosted authorization and physical supported browsers. Keep sample photos local unless separately designed/approved. Update late-failure explanation; Firefox/WebKit still unavailable on review runner.

## DEV-05

V1 typed sections text, image, text-image, schedule, story, dress-code, travel, gallery and note. Existing tests verify retained hidden values and no guest markup/media for disabled sections. Multiple Naadu ceremony rows are independent; a freeform text block is not evidence for the full banner, ticket-information, performer, guest, rules, maps or multi-venue block catalogue.

Evidence: `workers/shared/invitations.mjs; tests/customer-invitations.test.mjs; tests/studio-section-reorder.spec.ts; tests/studio-section-duplicate.spec.ts`.

Next: After REQ-014/116 and D02, enumerate supported schema/control per template and verify hide/show/reorder and canonical venue linkage in preview and published output. Any ticket-information block is display only; no checkout or entitlement inferred.

## DEV-28

Lock inventory records versions, declared licenses and integrity with review-before-distribution dispositions; both model and provider registers are header-only. Asset registry has 258 entries and explicitly labels Little Moon sample WebPs as fictional demo art requiring terms review for commercial use. Neither a lockfile nor provenance implies approvals for gateway, model, soundtrack, editor or rights.

Evidence: `docs/phase0/registers/lock-inventory.csv; docs/phase0/registers/models.csv; docs/phase0/registers/providers.csv; package-lock.json; studio-source/service/package-lock.json; design/asset-library/asset-registry.json; research/references/production-tools.md`.

Next: After REQ-039/D21, record each selected tool/model/version/hash, actual asset/data license and usage limits, consent/region, support/fallback and approved benchmark before any shipping/enablement. Leave unqualified providers/model weights and assets disabled.

## REQ-024

Selected local Naadu/Temple cases verify no-motion/Skip/focus/silent paths and native date/navigation routes. Shared wedding sound start checks active user activation; data-music-autoplay=once can request playback from a user-activated details/Skip path in flagged demos. That is neither unattended audio evidence nor blanket proof all Skip actions stay silent after a click.

Evidence: `src/templates/shared/invitation-client.ts; tests/naadu-mobile-opening.spec.ts; docs/phase0/evidence/2026-12-22-naadu-mobile-opening.md; docs/phase0/evidence/2026-12-22-temple-cover-details-access.md; docs/phase0/evidence/2026-12-22-native-demo-calendars.md`.

Next: After REQ-004/D09, verify intentional audio/decline/failure and keyboard/touch/no-JS/reduced motion across all approved paid guest renderers and representative physical devices; separately verify Studio disabled/enabled isolation. Required Firefox/WebKit runner binaries absent in prior preflight.

## REQ-038

Pinned Little Moon demo names srcset 506w/380w; exact checked-in bytes are 506x506 and 380x380. Customer renderer normalizes editable alt text but emits a single src per issued image; upload validation and Studio private PNG proof metadata stripping do not establish a shared customer derivative pipeline or fallback on derivative loss. Demo asset provenance exists, commercial rights not approved by this check.

Evidence: `src/templates/little-moon/Invitation.astro; public/art/baby-shower.webp; public/art/baby-shower-small.webp; workers/shared/invitations.mjs; workers/application/media.mjs; studio-source/service/images.mjs`.

Next: After REQ-037/D03/D09, prove permitted original source custody, responsive per-device derivative/crop generation, approved delivery metadata stripping and no unrelated access. Verify failed/missing derivative fallback/geometry and meaningful alt in affected supported browsers and published links; rights review independent.

## REQ-116

D14 confirms both formal content section and separate Studio Invitations area. Current shared runtime SECTION_TYPES has text, image, text-image, schedule, story, dress-code, travel, gallery and note; none is a formal role/wording block bound to canonical functions. Manual text and date/venue sections do not satisfy this contract.

Evidence: `docs/phase0/registers/decisions.csv; workers/shared/invitations.mjs; workers/shared/invitation-themes.mjs; tests/customer-invitations.test.mjs`.

Next: Keep REQ-004/009/014/019/086 and D02/D03/D14. Qualify dedicated editable template manifest, reviewed wording/names/roles and canonical function IDs, then native hide/show/reorder plus frozen guest output and Studio-off/on isolation. Hiding must not alter access, project or purchased term.
