# Release readiness and evidence index

Baseline [17f8cf63](https://github.com/Spidy092/shubhavele/tree/17f8cf6317f12eefb94ec6e6d641e47dcf99833c) · 25 December 2026. **Full commercial acceptance has not been demonstrated.** This is a source and evidence review. No new production probes, screen renders, transactions, hardware tests, restores or design approvals were performed. Do not roll back a verified working subset solely because other features remain open.

## How to use the ten documents

1. [01-customer.md](01-customer.md)
2. [02-requirements.csv](02-requirements.csv)
3. [03-screens.csv](03-screens.csv)
4. [04-components.md](04-components.md)
5. [05-tokens.md](05-tokens.md)
6. [06-journeys.md](06-journeys.md)
7. [07-responsive.md](07-responsive.md)
8. [08-accessibility.md](08-accessibility.md)
9. [09-templates.md](09-templates.md)
10. [10-readiness.md](10-readiness.md)

Join 02 and 03 on exact semicolon-delimited IDs. The 47 CU entries cover 34 route groups or source anchors and 13 targets. The 34 original ST entries include two cross-cutting state groups. ST-X1 to X3 add portfolio/storefront scope and two activation entry points. All 23 SA IDs follow the Admin atlas order. These 107 records include states and optional workflows, not 107 deployed pages. Individual repeated records, visual variants, internal pilots, backend endpoints and external provider consoles are not standalone product screens. See 09 for all 37 invitation variants.

[Studio map](../design-wireframes/studio-screen-map.json) supplies direct references and dated implementation boundaries. [Admin atlas](../design-wireframes/super-admin.html) supplies screen labels and route hints. CU, SA and ST-X mappings are analyst links to [backlog](../baseline/Backlog-v3.csv) scope. A link can describe dependency or impact, not necessarily a direct UI feature. [Layer assessment](../evidence/2026-12-24-frontend-backend-layer-assessment.csv) is dated. A source anchor, illustrative control or proposed path does not establish access. Use current receipts over older wireframe labels. For example SA-02 now has a [source dashboard](../../../workers/application/admin-dashboard.mjs) and signed-out protection, not proof of a privileged session.

## Register checks

- [Work register](../registers/work.csv), 171 IDs. Blocked 55, In progress 23, Awaiting review 60, Awaiting integration 11, Ready 20, Explicitly deferred 2.
- Partial 153, Pending 18. Acceptance open 171. P0 blocked 32. File presence is not acceptance.
- [Execution](../registers/execution.csv), 129 scenarios. Not run 121, Passed 8. Scenario references in 02 are requirement-level candidate checks. Add missing cases without rewriting historical results.
- 168 rows have workflow links. OPS-integration covers DEV-27 with clean checkout, dependency, migration and combined-build verification. OPS-portability covers LIVE-14 and DEV-30 with provider-neutral export, checksums, isolated import and access parity. No AWS migration authorized.

## Scope reconciliation

Reuse existing patterns in 04 and 05. Apply 07 and 08 to every applicable state. The requested welcome guide, favorites, onboarding progress and device session management are proposed enhancements with related IDs only. Verify existing behavior and obtain separate scope tracking before counting new features. Recent projects belong in CU-13, renewal clarity in CU-29 and guided custom support in CU-42. Studio assignment, operations checklist, booking conflicts, communication history, quota, pending approvals, revisions, delivery history, upload retry and closure belong in journeys 06. For Admin, add scoped search across permitted entities only after validating record-level grants. Use SA-04/05/07 for history, SA-09/10/17 for limits and expiry, SA-13 for assignment, SA-18/20 for privacy and audit, SA-22 for flags and provider health. Verify backend contracts before building new controls. No duplicate ticket for an existing capability.

## Go/no-go checks by release scope

| Area | Evidence or gap | Required next proof |
| --- | --- | --- |
| Customer | Prior email login reported. Full commerce journey open. | Test claim, reload, preview expiry, entitlement, stable publish and republish using isolated fixtures. Keep live Cashfree off. |
| Studio | Limited owner evaluation and signed-out health recorded. | Verify team activation, tenant and staff revocation, booking collision, gallery to approved album and private original denial. |
| Super Admin | Protected entry recorded. Real MFA enrollment and privileged actions unverified here. | Obtain authorized operator evidence, enforce scopes, deny self-grant and verify immutable audit. |
| Public assets | Prior /research/competitors/ returned 200. | Check deployment allowlist, unknown URLs, API content type and private route denial. |
| Recovery and backup | Dated D1 ledger and recovery notes only. | Automate isolated backup restore checks and compare schema, object references, deletion markers and permissions. Drill outages, record elapsed recovery and lost-write window. |
| Migration and rollback | Optional schemas are separately gated. | Rehearse old and new binaries against restored data. Restore previous routes and Worker versions without overwriting newer data. Verify read and write parity. |
| Jobs and duplicates | Operational proof pending. | Interrupt and replay uploads, notifications, publication and payment events. Assert one business effect, bounded retries, failed-job visibility and scoped manual recovery. |
| Limits and costs | No blanket spending permission. | Exercise simultaneous final quota writes, storage exhaustion, cost alerts and explicit overage approval. Do not silently upgrade. |
| Observability | Fresh alerts not verified. | Trigger synthetic app errors, queue lag, failed email and bounce. Correlate redacted events, confirm alert receipt and distinguish provider acceptance from inbox delivery. |
| Photography | Physical compatibility and real matching not certified. | Test camera plus firmware, laptop and laptop-free loss recovery, event isolation and manual QR retrieval. Keep real biometrics disabled. |
| Design | No independent template approval inferred. | Resolve UX-01, rights and per-role accessibility evidence before approving the applicable surface. |

Use [Agent 4 recovery](../../agents/agent-4/continuity-2026-12-25.md), [owner decisions](../owner-2026-12-25.md), [UX-01](../requirements/professional-ui-ux-v1.md) and [D06/D07 preflight](../d06-d07-production-preflight.md). At baseline [PR #103](https://github.com/Spidy092/shubhavele/pull/103) is pending. Verify deletion, restore fences, domain isolation and charges before rollout.

Agent 3 records screen, requirement, case, build, role, locale, device, fixture, observed result and sanitized evidence. Agent 4 verifies infrastructure, provider version, rollback and independent review of application changes. Reverse reviewer roles for infrastructure work. Mark blocked or not run explicitly. Keep a failing scope isolated. No overall percentage or authorization follows from this index.

