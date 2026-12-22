# Per-template version seam · verified against f2ff561

## Observed source
- `workers/shared/invitation-themes.mjs` exports a single immutable theme per ID. It does not choose or retain multiple versioned records. `workers/shared/invitations.mjs` pins one global template/schema/renderer trio and `renderInvitationHtml` resolves the theme from the current ID.
- `workers/application/migrations/0002_invitations.sql` stores `template_id`, mutable draft JSON and an integer draft revision. There is no template-version pin on mutable invitations. The app’s owner create and Naadu claim write only the template ID; versioned PUT validates against that existing ID.
- `workers/application/index.mjs`: `freeze` (lines 74–82) writes global constants as `_versions` into private immutable revision JSON. `publishedRender` (lines 153–174) refuses incompatible global constants, resolves approved asset variants, then renders the snapshot.
- The delivery Worker serves published R2 HTML. Adding a new renderer version should not alter that already-published HTML or require a new delivery binding.

## Smallest future implementation (not enabled here)
1. Add a registry lookup by `(templateId, templateVersion)` in the shared module next to the existing theme registry. A record must bind its exact schema and renderer versions; keep the existing v1 route and defaults unchanged. New entries stay unavailable until independently approved (D18).
2. At the owner-create and local-claim boundaries, choose the approved record server-side and write its immutable pin alongside the new draft. Do not accept a client pin as authority. Keep existing versioned PUT guards; validate with the persisted design record and reject a silent pin substitution.
3. In `freeze`, copy the stored record into the immutable revision instead of stamping whichever globals are current. At `publishedRender`, resolve the recorded renderer and its asset contract; worker jobs, preview and checkout reuse those same exact pins. Do not rewrite old bytes.
4. Leave legacy mutable drafts without a pin on the present read path until a migration, rollback and missing-version rule is reviewed. Existing frozen snapshots have version evidence and are a separate migration population. Do not infer rights or animated parity from catalogue membership, a version integer or these tests.

## Acceptance before wiring
Use only synthetic Woodland and Naadu fixtures. With a trial second version available in the fixture registry, prove a v1 draft still edits, renders, reopens and republishes using v1; the previously published R2 body remains unchanged; a mismatched or missing pin cannot write or publish; hidden fields/media stay excluded and old revisions retain their asset references. Add a reviewed migration and independently run mobile/no-script/reduced-motion/rights evidence before any release. D03, D10 and D18 remain open pending evidence. This bundle does not resolve per-design style ranges, locked order, visibility dependencies, or version retirement.
