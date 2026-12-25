# DEV-08 — observed Studio project and active membership row counts

25 December 2026 UTC. Source baseline [10d50d59](https://github.com/Spidy092/shubhavele/tree/10d50d593dd35134fd64229730fd9ce922141d88). [Reservation #111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8071076558). This is **data-only engineering evidence**, not a centrally measured trial entitlement or an authorized workspace access test.

## Exact existing data contract

- Studio base schema `studio-source/service/migrations/0001_photo_studio.sql` blob `8b2f81ded38650248224e02b9accf7511ee123d8`: one `photo_projects` record per project, with studio-specific client FK; one `photo_studio_memberships` row per studio/subject, active flag 0 or 1. Studio owner is a distinct stored subject; active membership count may include that owner. No project lifecycle state in base project table. Gallery rows are not project rows.
- Studio `worker.mjs` blob `a1e13c2aaed5e42a015be039ea1ec1222fd523c1`, L465–477 existing collection mapping/listing reads project rows with exact Studio predicate and current member predicate; L282–296 owner assignment context reads active memberships and assignment rows independently. Those routes are unchanged and **not executed** by this test. `photo_assignments` is an independent table (proposed 0006 blob `857b29bf4c4e92c7894bda859903bc874a0ffcc8`); `photo_booking_history` is immutable revisions (proposed 0005 blob `3fff35788ae009bed472eeae95e3fa26d2405850`). Neither invitations, booking rows, revisions nor galleries determine a project or membership count.
- `workers/application/studio-trials.mjs` currently reads applicant/request state and receives caller-supplied activeMemberCount in a capacity shape helper; the optional trial schema `workers/application/optional-migrations/studio-trials/0001.sql` blob `e4031e336bbb5ffcc1f02f1955991c9b15703201` has no trusted Studio ID binding, project/seat usage records, or pinned setting revision. Existing costing planner blob `63cb784a7dfae2115e0cf6ad7285d4dd109d0573` explicitly disclaims measured usage and says event counts do not determine seats/projects.

## Observed local database measurement

New isolated `studio-source/service/tests/trial-project-seat-usage.workerd.test.mjs` blob `1f410c35efb285c4107073d13c84158e0b23af64`. Node 24.24.0, Miniflare 5.20261210.0 and Workerd 1.20261210.1 (installed local dependencies same versions as Studio lock blob `6652aa2f7ab76dc78d205a0915978eaccd1ffa27`). Exact base migration blob matched before execution. Test uses native disposable D1, no application Worker loaded, no identity service, no route access, no activation/provisioning/revocation/grant operations. Synthetic historical row preconditions only; fixture fetch stub returns 405 and outbound service returns 503. Prior ordinary route fixture was unavailable after local environment restart; this does not substitute for actual current authorized entry point evidence.

`node --test tests/trial-project-seat-usage.workerd.test.mjs`: **1/1 passed**, no skip/fail/cancel, test 1,763.858 ms, process 2,628.596 ms.

| Fictional workspace | Project records | Active membership records | Active owner records | Inactive membership records | Gallery records |
|---|---:|---:|---:|---:|---:|
| A | 2 | 2 | 1 | 1 | 3 |
| B | 1 | 2 | 1 | 0 | 0 |
| Empty existing workspace | 0 | 1 | 1 | 0 | 0 |

Same displayed project names remain distinct persisted records. Reused fictional member subject across Studios is scoped by Studio. Missing workspace record is null, not a valid zero-usage account. Queries count rows in exact Studio only. Booking/assignment exclusion is source inspection, not executed optional-schema assertion. No policy default, new source helper, trial migration, access rule, or allowance enforcement added.

## Remaining integration (not accepted)

Use an authoritative trial request to existing approved trial workspace association, not applicant ID guessing or a booking/directory lookup. Independently confirm owner and inactive/member semantics in actual approved trial seat policy; active membership measurement alone does not define billable seats. Current project record count has no lifecycle semantics; any future archive/deletion counting rule needs explicit reviewed policy. Production entitlement approval, exact current provisioned Studio identity, mounted scoped meter, consistent photo/byte measurements, current versioned limits, atomic enforcement in actual existing mutation paths, expiry/conversion and controlled hosted test remain separate. No default trial activation, real grants, purchase, payment, provider call or live migration. DEV-08 remains awaiting integration and acceptance open.
