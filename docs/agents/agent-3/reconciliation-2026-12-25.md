> **Reconciliation Note (2026-12-25T07:15Z, against `origin/main` `b98f55c`):** Recovered from historical branch `agent3/quality-integration` (`03fc7fc`). At current `main` (`b98f55c`), PRs **#95, #97, #99, #101, #93, #89, #82, #47, #98, #100, #102, and #104–#108 are MERGED**; PR **#103** (`bbdd0d1`) remains **OPEN** with corrections in **Draft PR #109** (`429fba7`). **Agent 1 owns the shared `work.csv` / `execution.csv` requirement tracker** — this file is preserved QA evidence only and does not supersede `work.csv`.

# 25 December 2026 Owner Decisions Reconciliation Report

**Authoritative Source:** [PR #94](https://github.com/Spidy092/shubhavele/pull/94) (`docs/owner-decisions-20261225`, commit `050ed258c2e117f6679f3d6b2607b1db1950346`)
**Baseline `main`:** `b9afc471bbafa8db85f004a4e4ac1ff84be14eef`
**Independent Review of PR #94:** LGTM ([comment `8056089056`](https://github.com/Spidy092/shubhavele/pull/94#issuecomment-8056089056)) — `0` duplicate IDs, `0` broken decision→work links, `16` new `decisions-log.csv` entries.

> **Important correction from actual PR #94 diff:** The PR was expanded from 14 to **16 owner directions** and from 137 to **139 distinct requirements**. **Both D06 (Customer custom domains) and D07 (Per-invitation opt-in RSVP, default off) are APPROVED for development** in PR #94 (`050ed25`). Existing invitations and static templates retain the disabled RSVP baseline.

## 1. Exact Revised Register Counts (`b9afc47` → PR #94 `050ed25`)

### All 171 Requirements
| Dimension | Value | Count |
|---|---|---:|
| **`state` (formal acceptance)** | `Acceptance open` | `171` |
| **`local_implementation`** | `Partial` | `153` |
| **`local_implementation`** | `Pending` | `18` |
| **`delivery_state`** | `Blocked` | `55` |
| **`delivery_state`** | `Awaiting owner decision` | **`48`** *(was `60`)* |
| **`delivery_state`** | `In progress` | `23` |
| **`delivery_state`** | `Ready` | `20` |
| **`delivery_state`** | `Awaiting review` | **`12`** *(newly moved D06/D07 tickets)* |
| **`delivery_state`** | `Awaiting integration` | `11` |
| **`delivery_state`** | `Explicitly deferred` | `2` |

### 139 Requirements Affected by the 16 Directions
- By agent: **Agent 1: `82`**, **Agent 2: `57`**
- By `local_implementation`: **`Partial`: `121`**, **`Pending`: `18`**
- By `delivery_state`: **`Awaiting owner decision`: `47`** *(was `59`)*, **`Blocked`: `43`**, **`In progress`: `13`**, **`Awaiting review`: `12`**, **`Awaiting integration`: `11`**, **`Ready`: `11`**, **`Explicitly deferred`: `2`**
- The `12` newly moved to `Awaiting review`: `REQ-067`, `REQ-069`, `REQ-070`, `REQ-071`, `REQ-072`, `REQ-073`, `REQ-076`, `REQ-079`, `REQ-080`, `REQ-081`, `REQ-120`, `REQ-124`.
- Remaining `48` `Awaiting owner decision` (across all 171) still depend on unresolved commercial prices, retention durations, trial limits, D21 biometric approvals, and D08 provider checks — tagged primarily `D10` (`26`), `D13` (`23`), `D09` (`13`), `D04` (`12`), `D11` (`11`), `D16` (`8`), `D12` (`7`), `D05` (`5`), `D03` (`4`), `D08` (`4`), `D21` (`2`).

## 2. Actual Code Inventory on `b9afc47` (No Assumed Gaps)
- **D04 Pricing:** `workers/application/optional-migrations/native-pricing/0001.sql`, `tests/operator-pricing*.test.mjs` exist on `main`.
- **D06 Custom domains:** `workers/application/optional-migrations/site-continuity/0001.sql`, `tests/domain-claim-preflight.test.mjs` (**`8/8 PASS`** on `b9afc47`), `tests/hosting-alias-ledger*.test.mjs`.
- **D07 Opt-in RSVP (default off):** `workers/application/rsvp.mjs`, `workers/application/optional-migrations/rsvp/0001.sql`, `tests/customer-rsvp.workerd.test.mjs` (**`8/8 PASS`** on `b9afc47`), `tests/no-rsvp.spec.ts`. *(Conflicting draft PR #96 was immediately closed once this existing stronger R2-verified module was confirmed.)*
- **D09 Support routing:** `workers/application/optional-migrations/native-support-case/0001.sql`, `tests/native-support-case.workerd.test.mjs`, `tests/project-support-routing.test.mjs` (**`5/5 PASS`** on `b9afc47`).
- **D18 Printable / templates:** `workers/application/optional-migrations/printable-private/0001.sql`, `workers/application/optional-migrations/native-template-lifecycle/0001.sql`, recent template typography/accessibility fixes on `main`.
- **D21 Biometrics & Cashfree:** remain strictly disabled.

## 3. New Implementation Batches Delivered (Additive, Default-Off)
1. **Batch 1 — [PR #95](https://github.com/Spidy092/shubhavele/pull/95)** (`c0ef91e`, `agent3/owner-decisions-batch1`):
   - `workers/operator-access/migrations/0004_business_settings.sql` + `workers/operator-access/settings/index.mjs`: 18 configurable setting keys with approved defaults (`["en","kn","hi"]`, `grace_days=15`, `shared_limit=3`, `domains.custom_enabled=false`, `rsvp.default_enabled=false`, `studio.trial_enabled=false`), `null` for all unapproved numeric limits, immutable revision/audit triggers, and SQL hard locks on `D21` biometrics, `D22` auto-overage, `D07` default RSVP, and `D17` shared previews.
   - `workers/application/hosting-lifecycle.mjs`: pure controlled-clock `D05` hosting state machine (`active` → 15-day `grace` → `expired`), idempotent reminder planner, renewal preserving remaining paid time, `neverDeleteFromExpiry: true`.
   - Developer verification (Node `v24.24.0`): **`4/4 PASS`**, `0` skipped (`3.52s`).
2. **Batch 2 — [PR #97](https://github.com/Spidy092/shubhavele/pull/97)** (`126f9ed`, `agent3/owner-decisions-batch2-d03-d10`):
   - `workers/shared/locales.mjs`: `D03` configurable launch locale registry (`en`, `kn`, `hi` + extensible BCP-47 tags), safe fallback, `pending-fluent-review` flags and `requireApproved` fallback gate.
   - `workers/application/retention.mjs`: `D10` per-service retention evaluator (`policy-unset` / `dryRunOnly: true` when `null`), 5-copy-class deletion inventory (`original`, `derivative`, `cache`, `log`, `backup`), and tenant-scoped restore tombstone reconciler.
   - Developer verification (Node `v24.24.0`): **`2/2 PASS`**, `0` skipped (`0.11s`).
