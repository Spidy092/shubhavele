# AT-C07: first successful publication activates the purchased hosting clock (local native gate)

**Result: Passed for the literal gate-level scenario in the explicit isolated local fixture only.** Not a hosted, merchant, production authority, release or linked requirement acceptance.

- Exercise: Pay before publication, fail the first publication, retry successfully, then republish later.
- Expected: Entitlement is granted without an active clock; first successful promotion activates the purchased term once. Retries/republishes do not charge twice or reset the clock.
- Tested product candidate [3ee11c32eb628503303fbd7fddfac4e17c893246](https://github.com/Spidy092/shubhavele/commit/3ee11c32eb628503303fbd7fddfac4e17c893246), source-only integration [1eb90dbcdbdff0d992c7ccab2bded63cc9d6b876](https://github.com/Spidy092/shubhavele/commit/1eb90dbcdbdff0d992c7ccab2bded63cc9d6b876), verification-only [a146a814b0e3cffcf888192605c5d4c2c1c23e63](https://github.com/Spidy092/shubhavele/commit/a146a814b0e3cffcf888192605c5d4c2c1c23e63), closed unmerged.
- Exact new native test: `tests/publication-local-calendar-first-emitter.workerd.test.mjs` blob `a66fb2ce14681d36fdb923504fdaa93efc8506b6`. [Actions run 53250221648, job 164905547265](https://github.com/Spidy092/shubhavele/actions/runs/53250221648/job/164905547265), 2027-01-02 04:48–04:49 UTC. 25 preimage pins; **7/7 passed** (one full causal new case, six adjacent guard/bridge cases). Candidate offline contracts, guest and visual checks green. Original red #1011 and diagnostic #1012/#1013 retained; current exact CAS materialized CTE corrected native D1 expression-depth failure, not weakened authorization.
- Environment/model: isolated native Workerd application and local D1/R2, separate local guest-delivery Worker, explicit local-only sold calendar pin, first-emitter and bridge fixture gates. Verified fictional owner and signed-out guest; native request client, not physical device/hosted browser; no real account or external egress. Synthetic payment provider adapter and deliberately injected native storage failure and lost receipt.
- Reviewer: SW Customer integration owner and two independent source/harness/gate reviewers. Reconciliation compares the literal scenario, current exact test/dependency closure and successful native evidence; no duplicate run.

## Observed causal journey

1. The verified fictional owner saved an invitation, created the fixed synthetic order, and used the existing immutable pre-capture sold-term fixture. One synthetic verified capture and one entitlement were recorded; sold hosting was awaiting first success, generation 1 expiry null and no live object or hosting receipt.
2. The initial real native R2 promotion attempt failed before live write. No hosting activation or guest object was recorded. No second payment was needed.
3. The conditional first successful native R2 live write lost its acknowledgement. The subsequent retry recovered the actual native object's upload timestamp and immutable generation/ETag receipt. The 12 India-calendar-month expiry was computed once from that first successful promotion; the explicit local guest path served the fictional purchased content. Ordinary unbridged delivery remained unavailable until the existing fixed bridge reconciled.
4. The existing generation 2 fixed bridge used the same paid bytes and permanent link with fixed expiry. A real later fictional owner save and generation 3 republish kept the same link, original expiry, receipt, retained archives and financial rows. Provider fixture counters did not increase for a second order or charge. No external requests.

All four literal gate outcomes were observed on the exact native fixture. This is a full local gate-level case, comparable in scope to the existing AT-C03 and AT-C04 local passes; it is not an operational field or release result.

## Limitations

The fixture's immutable pin occurs after a separate current-offer observation and existing synthetic order creation; no shipping atomic cross-D1 quote/order lock, actual eligibility mapping, provider, trusted production publisher, live configuration, actual payment or deployed delivery has been established. No formal acceptance of any linked requirement, physical device, public release, renewal, grace access or data-retention policy is claimed. Preserve all existing production/security/authorization holds and independent release prerequisites.
