# DEV-08 · merged settings seed test expectation reconciliation (2026-12-25)

Controller Wave5, exact main `10d50d593dd35134fd64229730fd9ce922141d88`, #111 planning 8067364285 and reservation 8067392307. Agent1's existing verification receipt #111 8065821853 reports `tests/business-settings.workerd.test.mjs:91` failed twice with 21 returned versus old 18 expected after #159 merged three nullable trial keys. This is a test expectation correction only, **not** a rerun or substitute for that existing native test.

## Exact static source reconciliation

Current source migration `workers/operator-access/migrations/0004_business_settings.sql` blob `934b5adf35767ca5b5a4b75779c040e13ff250e8` seeds exactly 21 distinct JSON values at revision 1. Source settings validators `workers/operator-access/settings/index.mjs` blob `6d868a5f0495e0325aef02cbeee2352dfba4588a` declare exactly the same 21 keys. The existing test blob `6b70b51444d4ee071ee0d84beaaf4420686c9fb1` asserted 18 rows and 12 explicit values before checking later operations.

Only the existing test's seed-receipt expectation block changes: count 21, exact complete sorted key set, all previous 12 assertions retained, nine omitted seeded values asserted explicitly (two empty lists, trial enabled false, three distinct trial photo/seat/project nulls, three null retention periods). Duration/storage and generic seats remain null, trial remains disabled, biometrics/overage/RSVP false, preview cap 3, grace 15 and launch languages en/kn/hi preserved. Owner technical pilot 7 days, exact decimal 1 GB, 100 photos, one seat and one project remains an engineering draft, not an actual seed or activation.

**Text-only verification:** isolated JS static comparator extracted SQL revision-one seed tuples as data, parsed JSON values, extracted validator property names, counted expected test rows and parsed literal seed-section assertions without importing/evaluating any service/test module:
- 21/21 distinct seed rows; 21/21 validator keys match exact seed key set.
- Baseline static count 18, 12 value assertions; corrected count 21, complete sorted key set, 21/21 seeded values match exactly.
- All 12 earlier assertions retained; source text outside the designated seed expectation block byte-identical.
- Candidate test blob `eebdab040c981ee015256b9df7151d96082ecc04`.

No runtime test, protected settings/auth/authority operation, migration, service call, actual data or grant, provider/rate/billing/activation, network to service, prior held operation or full-runner performed. Existing test owner/Controller must separately execute the authorized native receipt; static reconciliation is not native passing evidence. Independent source review requested.

## Remaining DEV-08 actual runtime handoff

The current actual source-only `workers/application/studio-trials.mjs` blob `92ed8307c18a067c896c1cb7d0e1fdf7462a2731` request/review shape consumes durationDays/storageLimitMb/seatLimit only; optional ledger schema `e4031e336bbb5ffcc1f02f1955991c9b15703201` persists day/MB/seat/timing and lacks dedicated photo/project, byte-native storage or pinned five-key settings revisions. Current application and Studio entry sources have no observed import/call of this trial helper; no agreed trusted settings-service adapter identified. Settings list returns key/revision/value/recordedAt from current protected settings source; not a trial service configuration authority.

Agent2/Controller need actual approved trusted versioned configuration adapter for exact five dedicated keys and enabled state, explicit canonical byte storage (decimal 1GB=1e9 bytes; exactly 1000 decimal MB only when semantics/divisibility confirmed; no arbitrary rounding), durable snapshot of approved limit values/revisions and measured photos/projects/bytes/active seats separately, trusted time/window/expiry and existing authorized review/purchase-conversion. No default or fake usage, no event=project inference, no generic seats or three customer shares repurposed. The absence of that current trusted runtime or byte-native persistence is a blocker, not implied permission to add an alternate helper, migration, route, grant or entitlement model. The merged planner remains explicit engineering reference only. No formal DEV-08/25 acceptance or deployment.

Two files only; independent review and authorized owner native run before considering formal delivery/acceptance. Omit/revert this test/evidence candidate without changing any settings source or data.
