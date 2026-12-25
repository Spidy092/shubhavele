# Dot wave 2 J · Studio trial input validation and seat capacity

25 December 2026 UTC · source-only candidate · verified base `fbad1ae8f9d39c810159d0aec9f75a4334860bf4`. [D19](../owner-2026-12-25.md#d19), [DEV-08](../tickets/DEV-08.md), [D17](../owner-2026-12-25.md#d17). [Coordination #111](https://github.com/Spidy092/shubhavele/issues/111) ([exact reservation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8060382750)). The existing #101 trial helper and optional schema are source-only; no application router mounting was observed. Agent 1's requirements audit likewise identifies trial ledger integration as outstanding.

## Baseline defects and scoped correction

| Exact baseline observation in local native D1 / arithmetic fixture | Corrected behavior |
| --- | --- |
| `trialEnabled: 'false'` returned 201, storing pending trial. | Require literal true for current trial policy and verified identity from trusted caller, not truthiness. |
| Positive fractional configured trial duration returned 201. | Configured limits must be null or positive, safe integers; reject malformed objects and unusable timestamps/expiry. Explicitly unset and partially set limits remain null/pending. |
| Empty reviewer identifier advanced pending request to `trial_active` with 200. | Require a valid opaque request/reviewer identifier and representable review timestamp before mutation. |
| Synthetic duration `Number.MAX_SAFE_INTEGER` days returned 200 with unusable expiry. | Check expiry is a positive forward, JS-safe, representable millisecond timestamp; no commercial maximum chosen. |
| Missing measured active member count allowed an allocation (implicitly zero). | Capacity fails closed without a nonnegative safe integer count and a positive safe integer requested-seat count; compare via subtraction. |

The one pending→active conditional UPDATE already admitted only one concurrent reviewer and remains unchanged; no automatic production access or promotion. D17's separate three shared previews are unchanged. The existing one-seat operation default remains a seat-request amount, not an allowance default. A capacity result is arithmetic evidence, **not** an atomic seat allocation. No real prices, trial duration, storage, seat quota, policy, grants, or identity are established by this patch. Caller-supplied-shaped values are not themselves proof of authority; any mounted adapter must derive current identity/policy/usage and separately authorized approval from trusted server state.

## Local measured verification

Node `v24.24.0`, project-pinned Miniflare `5.20261210.0`, real disposable Workerd D1 with unchanged exact optional trial schema and fictional fixtures. Existing local pinned package files reused read-only; no repository dependencies changed.

```sh
node --test tests/studio-trial-validation.workerd.test.mjs
node --check workers/application/studio-trials.mjs
node --check tests/studio-trial-validation.workerd.test.mjs
```

- Baseline red: **1/6 pass, 5 fail, 0 skipped** (20.00 s). The five reproduction groups above failed independently; one concurrent valid-review winner remained green.
- Candidate green: **6/6 pass, 0 fail, 0 skipped** (45.42 s runner duration; concurrent developer workloads). Focused tests cover typed boolean verification, malformed/unsafe/fractional limits, unknown/partial configuration, invalid identity and timestamps, absent reviewer attribution, unsafe expiry, pending state unchanged, concurrent one-review winner, replay denial after transition, measured/invalid seat counts and preview-limit separation. Syntax checks both pass.
- Tested candidate Git blobs: source `fded20a213c19eaf2334b9751282a2aa06f3c881`, test `12008badbda0a6ea32fc1b451a89e7951ed66764`.

## Remaining gates

Independent review at exact head; original combined #101/batch4 suite, full build, full application/browser flows and hosted role/tenant enforcement were not run. Actual approval-by-permitted-team, application request/list/review UI, repeat/expired trial policy, quota enforcement transaction, D16-A purchase/activation/conversion, current grants, private data retention and real reconciliation remain separate work. Source validation must not imply approval of any missing owner decision, production Studio activation, data retention or commercial terms. No shared router, schema, operator/settings/config, requirements register, paid provider, live data, environment or deployment change. Roll back by withholding the scoped source candidate; no migration or provider rollback needed.

## Follow-up: applicant-owned trial status projection

Initial validation candidate `917a5f19c652da80ace8340d33b3e6779688927c` is preserved in branch history. The optional schema already records pending/active/expired states and the exact started/expiry timestamps, but the module had no status read and no runtime route. The approved narrow follow-up adds `getOwnStudioTrialRequest`: a read-only exact ID + applicant lookup. A future trusted adapter must derive applicant identity from authenticated server state; a request-body/URL claimant is not authority. Return only the applicant's own safe trial fields; no reviewer identities, review notes or unrelated rows. At or beyond the exact valid stored cutoff an active trial projects as expired without modifying the persisted row or reviving an explicitly expired state. Missing, nonrepresentable or inconsistent active timing/limits fail closed with 503. Cross-applicant and missing rows share 404. This projection is not approval, usage enforcement, atomic seat allocation or a production entitlement check.

- Prior exact validation head lacked this method: focused `--test-name-pattern='applicant status uses exact'` red 0/1 passed (3.33 s; missing export).
- Corrected combined `node --test tests/studio-trial-validation.workerd.test.mjs`: **7/7 pass, 0 fail, 0 skipped** (82.60 s runner duration, concurrent test workloads). Preserved six existing groups and measured pending/own status, exact pre-cutoff/cutoff/post-cutoff, cross-applicant 404, no reviewer/private field exposure, persisted state unmodified, never revive explicit expiry, malformed active cutoff deny. Both source/test syntax checks pass.
- Exact corrected tested blobs: source `f24815a494ef5e901f51017283fe53429833ce8d`, test `a0ee11387c97fb7ed01a3e9ebaf06c455758d207`.

No mounted request/list/status/review/expiry integration exists, no dedicated trial reviewer permission was established, and generic Studio authority cannot be repurposed. A controller-owned integrated path must establish exact current applicant identity, configured limits, approval authority, repeat/expiry use and actual quota/activation/conversion before any role or entitlement. No team-list route, approval/activation UI, schema, auth, grant, settings, provider, production or acceptance change was made. Independent review remains required.

## Independent chronology finding and narrow correction

Independent review of `13376f3da6a3aa045d11cbd24d43111d0c35de56` confirmed the seven existing tests, then found a pending trial could activate with a trusted supplied review time preceding its persisted creation time. The bad row would subsequently fail the status projection. Exact prior source reproduced **200 instead of 409** at NOW−1 (selected red 0/1 passed, 2.70 s).

The existing one-winner activation SQL now requires `created_at <= ?` with the same trusted review time bound alongside the exact pending state and request ID. No schema, authority or status policy changes. Early review returns the existing guarded conflict and leaves every field pending/unchanged; at the exact creation timestamp a valid review still succeeds. Full `node --test tests/studio-trial-validation.workerd.test.mjs`: **8/8 pass, 0 failed/skipped** (18.40 s); source/test syntax checks pass. Exact corrected blobs: source `92ed8307c18a067c896c1cb7d0e1fdf7462a2731`, test `7d96724b55a00cb4e4802ff03f1727de9e0d9320`. No repair or mutation of prior records, no new scope or live grant. Re-review exact corrected head independently before integration.
