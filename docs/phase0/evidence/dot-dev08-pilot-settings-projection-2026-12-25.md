# DEV-08 — merge-aware pure pilot settings projection (2026-12-25)

Base main `a0147a7f450aaba3118a11c5134f4d33700b6bb9` after controller merges #117/#159 and #160. Owner engineering pilot decision #111 comment 8064058520: configurable 7 days, decimal 1GB, 100 photographs, one seat and one project. Reservation #111 comment 8064810830. No actual activation approved or performed.

The merged dedicated settings source `workers/operator-access/migrations/0004_business_settings.sql` exact blob `934b5adf35767ca5b5a4b75779c040e13ff250e8` lists five dedicated trial values as null seeds. Existing pure #160 projection only mapped two because the other three source keys were absent at that earlier base. Mapping now consumes the actual merged source key set in the standalone data-only rehearsal:

| Candidate key | Explicit engineering draft value |
| --- | ---: |
| studio.trial_duration_days | 7 |
| studio.trial_storage_bytes | 1,000,000,000 |
| studio.trial_photo_limit | 100 |
| studio.trial_seat_limit | 1 |
| studio.trial_project_limit | 1 |

Neither trial_enabled (false source seed) nor generic studio.default_seat_limit (null seed) appears in the candidate. All values remain explicitly provided/validated; no current-setting inference or default/unlimited behavior. The formerly unresolved dedicated fields are now mapped and the previous source-gap indicator is removed; controller-approved versioned configuration and actual trial entitlement/usage integration remain pending/not mounted. Dated storage-only model and unknown total are unchanged.

## Executed

Exact pure source/test fixture Node 24.24.0; `node --test tests/studio-pilot-configuration-draft.test.mjs`. Baseline source `d6db932fce9cb0dd4b3c5c8bf054528244d9a63c` with updated tests: **4/7 pass, 3 causal red** (4.704s): owner and alternate candidate values plus actual merged static seed key match each lacked the three dedicated keys. Corrected source `fe08e6e408d9e4d9749b09859040e0191911a511`, tests `9985f5f4bdd635230a354de05b3d745634341056`: **7/7, zero fail/skip** (3.037s). The schema is copied/read as text only, never executed. Existing malformed-quantity and all unchanged storage arithmetic tests still green. Independent pure review separate.

No settings write or mutation, migration execution, protected runtime/Worker, auth/grant/authority, entitlement/activation, billing, provider quote/network, or production action. This is a useful pure consumer of the merged source shape, not proof of mounted integration, actual source deployment, actual configuration values or formal DEV-08/DEV-25 acceptance. No canonical register change. Revert three scoped paths to undo candidate while preserving merged #117/#159/#160.
