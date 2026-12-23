# 23 December 2026 · Blocker ownership, not release sign-off

Reviewed each `next_action` and decision reference at `8d8e61efeb1e3475a378314c3d0ea82e67f26df6`: 171 original IDs, 105 partially implemented, 66 pending, none formally accepted. Eight local scenario passes; 121 not run. 24 Ready + 16 In progress + 61 Blocked + 70 Awaiting owner decision = 171. This is not a count of decisions or agent utilization.

| Primary subject | Blocked | Awaiting owner |
|---|---:|---:|
| Identity, Studio custody, support and admin | 9 | 19 |
| Catalogue, authoring, rights and output | 11 | 14 |
| TEST environment, sharing, guest delivery and recovery | 11 | 5 |
| Commerce, hosting, activation and subscriptions | 13 | 8 |
| Event media: intake, private delivery and AI | 15 | 9 |
| Optional expansion, domains and portability | 2 | 15 |
| Total unique requirements | 61 | 70 |

## First hosted test

Immediate customer dependency: an authorized migration and postflight receipt for separate TEST D1. See the [pinned operator runbook](https://github.com/Spidy092/shubhavele/blob/3a5030c829290c88c3602baab0996b614dd5d32d/deploy/customer-staging/D1-OPERATOR.md). A reachable preview is not a database migration receipt. Then separately verify the exact scoped test release, host-only identity and delivery storage. Studio requires its own private origin, trusted identity, isolated D1/proof storage and named permitted test operator and fictional purchaser. Do not reuse production assets or infer privileges.

## Owner decisions before affected launches

- D09/D10/D13: exact support case fields and operator role; project edit/approve/publish/transfer authority; dispute/refund approval and audit/retention. Of 70 waiting rows, 43 cite D10, 29 D13 and 21 D09, with overlap.
- D18/D03: rights-cleared design versions, art/fonts/audio, supported languages and fluent reviewers. Keep agreed 28-first then six additional designs. Engineering can verify per-design parity; a test cannot confer rights.
- D17: define the separate three-member limit, owner inclusion and verification. Three fixed shared preview snapshots per account, expiring in one hour, are already agreed.
- D04/D05/D22: INR offers, payer, included storage/service, term start, renewal/grace and refund/cancellation policy. Owner deferred Cashfree registration until required rules are ready. Mock technical testing continues; no actual payment activation.
- D19/D20/D21/D23: trial limits, first permitted camera/firmware/OS/operator, privacy/consent and model-weight approval, operational targets and actual devices. Continue synthetic failure testing and preparation. Real biometric processing remains off.
- Defer optional D06, D07 beyond no-RSVP baseline, D15 and future AWS transfer. 18 of 70 decision-dependent rows are Phase 9 conditional expansion. Preserve confirmed decisions D01/D02/D08/D11/D12/D14/D16, including Studio billing clients initially and team-granted Studio access.

## Independent engineering

Backend auth recovery and isolation; versioned template manifests (REQ-004/034), keyboard and drag order (REQ-016), hide/restore/nav (REQ-015/017/019), photo retry (REQ-030/035); Studio approved photo picker and stale-version recovery (DEV-13); synthetic file/space/duplicate-receipt tests; isolated D1 checks and mocked checkout ordering; accessibility and independent regressions. Do not promote any requirement on a single local test.
