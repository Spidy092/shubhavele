# Frontend / backend implementation coverage — 24 December 2026

Read alongside the [Studio/admin crosswalk](2026-12-24-studio-admin-integration-crosswalk.md) and authoritative [work register](../registers/work.csv). This is an applicability/evidence inventory, **not a second tracker**. The original 171 IDs and acceptance states remain unchanged.

## What the counts mean

The team's tracker has a single implementation state per requirement, not per layer. Dividing 153 partial requirements by frontend/backend task counts or commits would invent a completion percentage. We read all 171 original requirement/acceptance descriptions, then classified whether each has a direct frontend and/or backend implementation obligation. Both can apply to one requirement; counts therefore must not be added. Pure governance/field qualification work is excluded from direct app-layer denominators; this does not waive acceptance. The optional assisted service REQ-074 needs scope clarification before layer applicability. An indirect effect on a screen does not by itself make a server-only storage, auth, payment or transport contract a frontend implementation ticket.

For the **44 reviewed core IDs** (customer editor/publish, Studio, operator and pricing), we recorded verified partial side evidence from source and executed local tests. No reviewed side was independently shown to cover the entire written criterion across all supported implementations. The other 127 IDs were classified for written applicability only, not audited for layer completion. For canonical pending IDs applicable to a layer, the row says tracker-pending; it does not assert code absence after recent merges.

| Metric | Frontend | Backend |
|---|---:|---:|
| Reviewed subset original IDs | 44 | 44 |
| Reviewed applicable IDs | 40 | 42 |
| Reviewed partial implementation evidenced locally | 39 | 40 |
| Reviewed applicable but unassessed | 1 | 2 |
| Reviewed N/A | 4 | 2 |
| All 171 known applicable | 132 | 163 |
| All 171 verified partial implementation (same audited subset) | 39 | 40 |
| Applicable, per-layer status unassessed | 77 | 106 |
| Canonical ticket pending, layer state not reverified | 16 | 17 |
| Applicability unclear | 1 | 1 |
| N/A in this layer | 38 | 7 |
| Fully code-complete certified by this audit | none certified | none certified |
| Full hosted acceptance certified by this audit | none certified | none certified |

Core reviewed subset partial evidence coverage: 39/40 = 97.5% FE and 40/42 = 95.2% BE. These are not completion ratios, not full project percentages and not estimates of actual live availability. Side-specific pending or fully code-complete counts cannot yet be rigorously determined from the current register. The row-level counts above explicitly show the evidence gap rather than treating unknown as unbuilt. On the full original register, 153/171 are Partial and 18/171 Pending, 171/171 acceptance open; the formal scenario register is 8 local passed, 121 not run. Those are separate from per-layer evidence or present public endpoint availability.

## Row semantics

- `verified_partial_local`: concrete layer code and narrow local/native/browser evidence, but incomplete acceptance scope/policy or not all designs/devices/real provider scenarios proven.
- `applicable_unassessed`: applicable but no independent side-level completion assessment in this pass; do not infer missing or complete code.
- `tracker_pending_not_layer_reverified`: the canonical original requirement is Pending, but current per-layer code absence has not been verified.
- `not_directly_applicable`: the written requirement does not directly call for implementation in this layer; indirect effects do not disappear.
- `applicability_unresolved`: product/service scope needs explicit decision.
- Hosted acceptance: no row is marked hosted accepted by this audit. Actual public site availability, restricted owner pilots, synthetic native D1/Workers, browser visual tests, hardware and real provider tests must remain distinct.

Evidence pointers are current tracker paths, not proof of success. For reviewed side details, see the row's assessment note and exact source/test pin in the linked crosswalk. To close a layer, independently map and execute the full applicable acceptance criterion against the integrated current source, verify failures and permissions, and record tested revision and real runtime/device/provider context. A subsequent hosted acceptance can be recorded only after actual authorized verification. Commit count, fixture pass, source merge and deployed HTML do not establish this.

[Full 171-row layer assessment](2026-12-24-frontend-backend-layer-assessment.csv).
