# DEV-08 / DEV-25 — pure pilot configuration and dated costing display (2026-12-25)

**Scope:** engineering-draft connector only, not integration into a protected setting, actual Studio trial, cost planner route, ledger or provider. Exact main `eb31d6998eeb2652622494329ec813f5034c5e8b`. Owner direct integration instruction issue #111 comment 8064058520 explicitly confirms configurable technical pilot **7 days, decimal 1 GB (1,000,000,000 bytes), 100 photos, 1 seat, 1 project**, not activation. Reservation #111 comment 8064100087. D19 and D04 retain separate production approval and commercial holds.

## Exact source mapping, not a write

Existing `workers/operator-access/migrations/0004_business_settings.sql` blob `f8fbdfd92abebf391677e0e00f11efe6822a399e` is a read-only source reference. It seeds current keys as follows; no actual live setting read or mutation:

| Existing setting key | Checked-in seed | Draft projection |
|---|---:|---:|
| studio.trial_enabled | false | **absent**; remain unchanged |
| studio.trial_duration_days | null | 7 |
| studio.trial_storage_bytes | null | 1,000,000,000 |
| studio.default_seat_limit | null | **absent**; not dedicated trial limit |

Dedicated trial photo/seat/project setting fields are not in that seed schema. They remain explicit unresolved values in the data-only projection, not invented setting keys or generic seat substitutions. No arbitrary revision-1 insert, existing setting handler or migration edit. The controller owns integration with #117 and actual authoritative settings shape, revision logic and the eventual user-approved runtime; this candidate cannot complete that missing connection.

The pure module validates explicit positive safe integers for all five quantities without coercion, missing-value defaults, implicit unlimitedness or additional policy/caps. It preserves decimal byte units even for fractional GB display. The approved engineering numbers are a named read-only reference object, not automatically selected defaults. Synthetic alternate values exercise configurability, not an owner decision.

## Costing distinction (dated planning, not a quote)

Source `docs/phase0/research/market-offer-drafts-2026-12-24.md` blob `61f635e0be9bb5dd6d67158fba92e5c7304ffcc4` gives a 24 December planning snapshot: USD 0.015 and announced USD 0.0185 per Standard GB-month at ₹93/USD (₹1.395 / ₹1.7205), decimal GB, 30-day month, assume zero free allowance. They are preserved historical scenarios, not newly refreshed or current rate claims. The model is explicit storage bytes × duration days × dated INR/GB-month / decimal bytes per GB / 30. It preserves exact rational INR numerator and denominator and rounds only the display to nearest paise. The approved engineering pilot yields marginal storage-only ₹0.33 / ₹0.40. The total is **null**, not zero; requests, transfer of connected services, compute/AI, messaging, DB, backups, taxes, support, temporary versions/exports and fees remain unknown. Neither a model rounded to ₹0.00 nor the free private offer means zero provider cost. The existing protected Studio cost planner is not executed or edited.

## Executed

`node --test tests/studio-pilot-configuration-draft.test.mjs`, Node 24.24.0, **6/6 passed, 0 failed/skipped, 872 ms**. Source blob `d6db932fce9cb0dd4b3c5c8bf054528244d9a63c`, test blob `b8525d6f6646965e6496aebac75ec54f22f49b7a`. Tests check exact owner draft values and mapping, synthetic alternative, malformed/missing data, dated estimate and unknown total, historical 50/100/250 GB-month storage-only figures, tiny nonzero and maximum safe-integer arithmetic. New standalone data contract, not a claimed red regression to an existing runtime. Independent review separate.

No external provider rate query, protected runtime/Worker/auth/entitlement/activation/checkout, actual data, spending or deployment. No source mount or canonical register change; DEV-08 and DEV-25 remain partial until controller integration and appropriate technical/owner acceptance. Revert these three files to remove only this proposal.
