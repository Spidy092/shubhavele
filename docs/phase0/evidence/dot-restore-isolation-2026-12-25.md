# Dot workstream F · Paired offline recovery isolation · 25 December 2026

**Owner decision:** [D23](../owner-2026-12-25.md#d23); [DEV-29](../tickets/DEV-29.md), [REQ-064](../tickets/REQ-064.md), AT-D04 partial evidence only. Current decisions preserve privacy, measured recovery and local testing; no new costs, release approval or guessed contractual objectives.

**Base:** `b98f55c901ab30599a2a3f4b06324dca464b2d53` (GitHub main read before and after focused checks). Open PRs #21, #23, #90 and #103 were inspected for changed-file overlap; all four new paths belong to this reserved offline scope. No changes to the shared requirement, scenario or execution registers.

**Gap reproduced:** existing `checkRestoreEvidence` validates one product at a time. Independently valid Customer and Studio envelopes can reuse the same synthetic database/bucket reference, backup group, isolated destination group or cross-source/target group while each succeeds. The paired checker rejects the overlap after requiring both original single-product checks to pass.

**New entry point:** [restore-isolation.mjs](../../../scripts/ph0/restore-isolation.mjs), [operating notes](../../../scripts/ph0/restore-isolation.md), [regression tests](../../../scripts/ph0/restore-isolation.test.mjs). Inputs are opaque scope, group and binding references. A trusted operator must assign the same canonical ref to a real resource across records. The checker cannot detect different aliases for the same actual cloud resource; only consistency of supplied records is verified.

**Measured verification** (disposable offline local environment, Node v24.24.0; existing helper, test and manifest files retrieved from the tested main revision with no changes):

```sh
node --test scripts/ph0/restore-preflight.test.mjs scripts/ph0/restore-inventory.test.mjs scripts/ph0/restore-isolation.test.mjs
```

18 passed, 0 failed, 0 skipped (2.27 s runner duration observed). Five new tests exercise independently measured SQLite/object fixture copies, a newer synthetic denial replayed from a separate fictional authority database, known-allowed control, all directions of cross-product group and binding alias reuse, missing/wrong product records, invalid component evidence and redacted CLI failure. They assert separately that both existing checks pass the cross-product alias cases. Thirteen existing per-product preflight and inventory tests passed unchanged.

**Limitations:** GitHub connector was available and exact source files were materialized individually; direct `git`/GitHub CLI did not have authenticated repository clone access in this isolated environment. Full repo quick lane, dependency install, build, workerd and browser suites were not run. The fixture database tables are fictional, not the actual application schema. No real customer or Studio records, backups, provider credentials, D1/R2 requests or production route changes were used. No live recovery timing, deletion lag, backup freshness/durability, RPO/RTO, provider-proven identity, authorized rollback/cutover, workload budgets or general acceptance is established. This change is developer-verified only and awaits independent review of the exact branch commit. Parent requirements stay open.

**Rollback:** the change adds a standalone CLI, tests and documentation only; discard the candidate without touching any runtime or recovery resource. Keep current provider bindings and all existing per-product checks.
