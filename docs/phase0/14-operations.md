# 14 · Operations, deployment and rollback

**Environment policy.** Use local capture and mocks, isolated development bindings, staging with explicitly approved provider test credentials and dedicated production resources. Verify account, hostname, Worker, routing, region, bucket, D1, queue, secrets and billing owner from the actual control plane. Committed sample IDs and flags cannot prove provisioning. Do not point test clients at production. No provider commands are authorized by this package.

**CI.** The workflow under .github/workflows is an offline contract and regression job after checkout and Node setup. It runs no deployment. The dependency-backed release script is separately required. Review action provenance, pin approved action revisions, configure required checks and independent reviews in the target repository. Preserve reviewer approval for workflow, migration, credential and dependency changes. Do not run arbitrary fork code with privileged tokens.

**Promotion.** Freeze reviewed commit, lock hashes, immutable builds, migration ledger, previous routing and current policies. Back up both independent stores and corresponding object inventories. Verify restore, scope, checksum and denial parity in isolation. Apply compatible expansions, recheck old readers, stage candidate, run scoped smoke and load tests, obtain recorded release decision and progressively route. Monitor error rate, queue age, processing delay, quota forecast, payment mismatches and suppression lag. Keep mutable status separate from historic approvals.

| Incident | Contain | Recover and verify |
|---|---|---|
| Incorrect photo disclosure | Suppress assets and grants, pause affected release, escalate privacy review | Determine exposure, follow approved notifications, test all variants and obtain reopening authority |
| Upload outage | Preserve cards, stop false complete status, queue locally | Reconcile missing objects and provider receipts, reprocess once, record exceptions |
| Payment discrepancy | Hold ambiguous fulfillment without deleting drafts | Independently reconcile capture, grant and provider receipt. Repair once and confirm correct payer. |
| Bad deployment | Freeze promotions and preserve current guest objects | Revert routing and compatible artifacts. Replay valid effects under latest custody. Confirm active and blocked fixtures. |
| Database or storage loss | Isolate writes and stop irreversible cleanup | Restore into isolated names, compare account, site, selection and object mappings, replay later grants and denials, resume only after validation |
| Capacity or vendor interruption | Pause optional processing, protect existing delivery, announce delays | Review budget and eligibility before fallback. Restore and test unattended search before resuming promises. |

The operational owner must record recovery point, recovery time, support coverage, alert destination, notification authority and billing escalation. No times or named people have been assumed. On every incident retain minimal timeline, affected scope, evidence, decision, owner, residual risk and retest. Never restore from an old snapshot over the sole live copy.
