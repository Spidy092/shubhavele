# Dependency map • 25 December 2026

Read each CSV's Dependencies field as the recorded immediate edges in work.csv. An edge means dependency review, not acceptance. The following paths group related controls. They do not replace those edges. IDs without a prefix below are REQ items.

| Workstream | Evidence at b98f55c901 | Remaining connection and independent gate |
|---|---|---|
| Identity and recovery | 025 → 091, 027 → 029. Compare public/app/studio.js and workers/application/index.mjs with auth.mjs and migrations/0001_auth.sql and 0002_invitations.sql. #82 replays a creation intent in the right account. | Exercise the same verified person across personal and approved Studio contexts. Preserve D16-A verified purchase and single-use activation. Neither a client link nor a sign-in establishes Studio staff scope. |
| Studio desk | 091, 068, 092, 093 → 078. Compare studio-source/service/desk.mjs, worker.mjs, directory-pilot.mjs, migrations/0003_owner_activation.sql and proposed/0010_directory.sql. #89 runs a local fixture entry. | Check assignments, stage totals, financial visibility and pending edits after refresh. Keep the Studio tree out of customer publication. |
| Proof and custody | 097–102, 104, 107, 120. Review service/review.mjs under studio-source and workers/application/handover-approval.mjs with its optional D1 schema. | Freeze site, media, crop and brand versions. Recheck designated approver and current custody at publish. Deny superseded proof, stale handover and revoked reuse. #114 still open. |
| Publication and controlled delivery | 049–051, 053, 056, 059, 085, 088. Compare application publication_jobs and publication_live in 0004_publication.sql with workers/delivery/index.mjs and optional/private-invitation. | #47 tested old bytes, revocation and generation fences through an optional entry. Establish owner setup, route selection and controlled cache coverage. A site cookie never grants a photo session. |
| Customer domain versus Studio branding | 067, 120, 124. #99 has D1 claims, suspension, removal and fallback. #101 adds consent-gated portfolio and branding. | D06 permits premium setup controlled by Super Admin. Authorize the plan, validate DNS and TLS, isolate tenant caches and prove detach fallback. Studio admin domains require separate proof. No storefront authorization follows. |
| RSVP | 069–072. workers/application/rsvp.mjs reads versioned event, grant, household and response records. rsvp-export-and-ui.mjs adds owner-only exports. See optional-migrations/rsvp/0001.sql. | Preserve existing and disabled no-RSVP behavior. Test published opt-in, scoped writes, import errors, disable, retention and withdrawal together. Reconcile #103 with #109 once. Leave implementation and QA to their owners. |
| Commerce | 041–044, 047–048, 087, 105–106. Compare public/app/commerce.js with payments.mjs, commerce.mjs, 0003_payments.sql, 0005_hosting.sql and 0006_commerce.sql under workers/application and its migrations. | Bind original buyer and exact terms to verified capture and one successful activation. #95 rules cover 15-day grace. Schedule, access during grace, taxes and final offers remain separate. Never infer deletion or auto-charge. |
| Creative and access | 006, 010, 012, 019, 024, 038–039, 066, 075, 083–084, 090, 116. Compare src/templates, src/studio, workers/shared and pinned-revision.mjs. | Require licensed versions, recoverable migration, editor and guest parity, fluent review in English, Kannada and Hindi and host-approved content. D18's 37 design records and the 29-layout test are different populations. |
| Photography | LIVE-01–14 and DEV capture, handoff and processing extensions | Pair event and device, reserve capacity, reconcile immutable original, require separate release and guest authority, then verify withdrawal through variants and restore. D20 needs device receipts. D21 blocks real matching. Use synthetic fixtures and manual delivery only. |
| Operations | 061, 063–065, 113–114, 117–118 | D23 delegates measurement. Verify restore isolation, deletion lag, recovery time, support routing and errors on a named workload. A readiness endpoint does not measure a conversion funnel. |

## Scope controls

Use docs/phase0/owner-2026-12-25.md, registers/decisions.csv and decisions-log.csv together. #100 and #98 correct the omission in #94. D03 governs languages, D02 governs occasions. D17 keeps three one-hour customer previews separate from Studio seats. Viewer limits and owner-seat treatment cannot be inferred. D19 trial duration, storage, seats and cancellation terms remain unset. D10 needs retention periods by service and deletion evidence for originals, derivatives, cache, logs and backups. D22 requires approval for every additional charge. No provider permission, paid operation, deployment or production acceptance follows from a successful local test.

## Complete denominator

The two CSVs contain all 115 individually assessed IDs. The remaining 56 were reconciled by exact ID, status, ticket and evidence path only. No disposition change is included for them.

- **In progress (23)** — REQ-026, REQ-035, REQ-001, REQ-004, REQ-037, REQ-007, REQ-003, REQ-008, REQ-011, REQ-013, REQ-022, REQ-009, REQ-014, DEV-04, DEV-07, REQ-086, REQ-030, REQ-040, REQ-057, DEV-10, DEV-12, DEV-13, REQ-062
- **Awaiting integration (11)** — REQ-092, REQ-127, DEV-08, DEV-09, REQ-093, REQ-103, REQ-109, REQ-112, REQ-108, REQ-119, DEV-25
- **Ready (20)** — REQ-005, REQ-034, REQ-020, REQ-015, REQ-016, REQ-017, DEV-05, REQ-028, REQ-031, REQ-033, REQ-021, REQ-018, REQ-089, REQ-045, REQ-046, REQ-052, REQ-054, REQ-055, DEV-03, DEV-29
- **Explicitly deferred (2)** — REQ-122, REQ-125

Review REQ-122 separately because D15 and #101 now cover optional portfolio controls. Keep REQ-125 storefront checkout disabled pending its own offer and checkout authority. Neither row should simply say “await D15”. Neither is part of the 60.
