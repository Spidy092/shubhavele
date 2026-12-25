# DEV-08 · exact versioned Studio trial policy data contract (2026-12-25)

Wave 6, current source base `10d50d593dd35134fd64229730fd9ce922141d88`. Owner engineering pilot: configurable 7 days, exactly decimal 1 GB (1,000,000,000 bytes), 100 photos, one seat and one project, not a default or activation. Reservation #111 8071048347. Existing #196 settings test reconciliation remains separate (native owner rerun outstanding). Current fresh-install enable flag false, dedicated five values null, no actual configuration or lookup performed.

## Existing trial source data contract

Add one pure normalization function to existing `workers/application/studio-trials.mjs` (policy hunk before the existing service functions). It uses existing numeric/record/time shape helpers and exact currently merged business-settings names/validation bounds. No settings access, independent role model, new grant, worker/API, actual usage or activation. Input contract from a **future trusted current-read adapter**:

`{observedAt, rows: [{key, revision, value, recordedAt}, ...]}`, exactly six current rows:

| Key | Output value |
|---|---|
| studio.trial_enabled | snapshot.enabled (boolean) |
| studio.trial_duration_days | snapshot.limits.durationDays |
| studio.trial_storage_bytes | snapshot.limits.storageBytes (exact bytes) |
| studio.trial_photo_limit | snapshot.limits.photoLimit |
| studio.trial_seat_limit | snapshot.limits.seatLimit |
| studio.trial_project_limit | snapshot.limits.projectLimit |

Output is `{ok:true, configurationState, snapshot:{observedAt,enabled,limits,sources}}`, or `{ok:false,error:'invalid_trial_policy_snapshot'}`. `sources` retains each of the six exact key/revision/recordedAt receipts under the mapped field name. No generic Studio seats, customer preview count, actor, permission, actual access or production promotion. Disabled false stays `disabled` even when limits supplied; enabled true with any explicit null is `incomplete`; only all five valid explicit values gives `configured` (data state, never an active trial). Missing/duplicate/extra/foreign/malformed rows, wrong types, unsafe/nonpositive numeric values, duration >90 days and storage >100GiB rejected per existing settings bounds. Revision is positive safe integer; observedAt/recordedAt nonnegative safe representable JS Date milliseconds; no recordedAt after observedAt. Different per-key revisions and older current values may be valid; no arbitrary freshness TTL. A shape check cannot prove latest/current coherent read, caller authority or appropriate configuration; trusted adapter must independently supply the actual coherent source snapshot.

The existing three-field day/MB/seat submit/review/status/seat allocation declarations are byte-identical, not wired here. Dropping photo/project limits or rounding arbitrary bytes to MB would be unfaithful. Controller/G and L separately own pending request and versioned byte-native persistence, not this hunk. Existing optional ledger/schema, conversion/team approval, actual current settings mount, measured seats/projects/photos/bytes/time and expiry/usage integration remain separate. No migration/actual data/operation. No general grant or customer account trial self-promotion.

## Focused tests and exact pins

Node 24.24.0, pure source extraction before the existing trial service declarations, actual settings migration and validator text read only. No service/test from prior held operator work imported/executed. `node --test tests/dot-wave6-studio-trial-policy.test.mjs`.

Baseline exact source `92ed8307c18a067c896c1cb7d0e1fdf7462a2731`: **0/7** (451ms), expected absent new export (new interface, not prior runtime defect). Candidate source `95a091740ad07e051b9f54c6e1a47afa4c0e64cf` and test `c898ef321e9b5560678464283b115ae0ccbe63b7`: **7/7 passed, no skips/fail (251ms)**. Exact source text pins: migration `934b5adf35767ca5b5a4b75779c040e13ff250e8`, validator `6d868a5f0495e0325aef02cbeee2352dfba4588a`. Cases: actual disabled/null seed, fictional engineering values + exact mixed revision receipts, disabled configured/incomplete data, malformed/duplicate/missing/foreign rows, timestamps/revisions, existing exact bounds/byte precision, detached scalar results/no generic seat or preview inference. Independent source review separate.

No actual settings read/write, permission, grant, authority, entitlement, trial usage/activation, protected route/module execution, provider/rate/billing/payment, network to service, actual migration, deployment or formal acceptance. This pure data contract is one actual-source prerequisite, not mounted runtime or implemented free-trial product. Revert only these three scoped paths; preserve all prior service behavior and settings source.
