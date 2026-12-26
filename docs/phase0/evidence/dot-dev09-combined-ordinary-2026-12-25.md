# DEV-09 combined current-main ordinary Studio acceptance evidence · 25 Dec 2026

Exact main `10d50d593dd35134fd64229730fd9ce922141d88` contains merged #173 designation audit, #175 gated booking API, #177 ordinary owner/manager office, #162 crew roster warning, #187 designation focus, #191 crew geometry. Current DEV-09 register explicitly calls combined keyboard, cross-project conflicts and fresh owner approval after loss; awaiting integration, not accepted. Owner decisions [cancellation](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064181287), [booking-only manager](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8064236233), [fresh explicit approval](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8065133714). Controller [Wave5](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8067364285) and [bounded exact new cross-project coverage](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8067405969). 28 initial/31 final open PR path lists, zero overlap with two new test/evidence paths. No shared source or existing test changed. #158 HOLD not rerun.

## Exact local source fixture

Node24.24.0, locked Miniflare5.20261210.0, Playwright1.65.1, scratch Chromium158.0.8127.0. Actual ordinary `/desk/operations/` Worker route, native disposable D1 and fictional identities/verified purchase/manager data; explicit local ordinary manager gate in existing fixtures only, no new production flag or actual authority. 20 tracked service files locally SHA-verified against exact main with zero mismatches:

| Service-relative path | Blob SHA |
|---|---|
| worker.mjs | a1e13c2aaed5e42a015be039ea1ec1222fd523c1 |
| desk.mjs | b210466bf4b82ddada1418a51f802fbbb93dfe56 |
| booking-manager-api.mjs | 1dd3a3d1c44b744aa50fde21a1cd72f61e58cd67 |
| booking-manager-contract.mjs | 9a6491a2b395263b6b6ca505974025f34c62f954 |
| review.mjs | 18b64ee9a388b0cfc1ac6ea8f35d580b3c46a786 |
| images.mjs | 6574fdbe72730fd977e8beac24663d1ef75e5ce7 |
| recipient.mjs | 6bbd3866f7fe36f44696a284544dd51b7cbdbc48 |
| owner-activation.mjs | 34061a6ecd16aa7ca244ac05e111401f12077693 |
| migrations/0001_photo_studio.sql | 8b2f81ded38650248224e02b9accf7511ee123d8 |
| migrations/0002_private_review.sql | a07d6d4f78bc1e9085e6fae2292de42647495b9f |
| migrations/0003_owner_activation.sql | 70c976da51867ce052f419e6a2ce8d4101340054 |
| proposed/0004_studio_requests.sql | 9d8a5cb343e76fadb2a4f5189dd798f15e1d6c7b |
| proposed/0005_booking_history.sql | 3fff35788ae009bed472eeae95e3fa26d2405850 |
| proposed/0006_studio_operations.sql | 857b29bf4c4e92c7894bda859903bc874a0ffcc8 |
| proposed/0012_booking_manager_events.sql | 9d1f0597eb2148e6d29a574e42a920868aa913ea |
| package.json | d536c717830abd5fee70c5092afdd89ee87a80af |
| package-lock.json | 6652aa2f7ab76dc78d205a0915978eaccd1ffa27 |
| tests/booking-manager-office.browser.cjs | 0f859f62c1726e2414e43d94363fe48ac871516d |
| tests/booking-manager-responsive.browser.cjs | f0302ccdf6bd402cdfdbb30966fd227e7f874370 |
| tests/booking-manager-roster-geometry.browser.cjs | 283d5bb3abe6d7c07ee52c73eb571ec2b0695fe4 |

## Current combined browser receipts

`PLAYWRIGHT_CHROMIUM_EXECUTABLE=<pinned scratch Chromium> node --test --test-concurrency=1 studio-source/service/tests/booking-manager-office.browser.cjs studio-source/service/tests/booking-manager-responsive.browser.cjs studio-source/service/tests/booking-manager-roster-geometry.browser.cjs` **3/3 pass**, 31.75s process, exit0, 0 fail/cancel/skip. No assertion or timeout changes.

- Existing #177 owner/manager/staff ordinary office 12.40s PASS: owner explicit designation confirmation/decline, restricted manager context and project choice, owner/ordinary staff boundaries and no manager delivery. Booking lost ACK readback same record, reschedule, reason cancellation preserves history/external reference; pre-network missing receipt retains authorized draft and explicit same-key retry; revoke clears stale manager editor, fresh approval required after synthetic membership loss/restore. Default off and evaluation marker behavior preserved.
- Existing #187 focus/responsive 8.10s PASS: owner 320 counterpart visible native outline/in-view, declined and transient read/write errors, no-steal and denial safe. Manager keyboard receipts in-view solid outline at 320/360/768/1440, no card/page horizontal overflow, same-key retry. Actual combined source now shows long roster checkbox 20×20 at 320 and 360 (previous #187 measured shrink before #191).
- Existing #191 geometry 4.92s PASS: actual 320/360/390/768/1440, checkbox all20×20, wrapping label target >=44, keyboard Space and associated label click, visible in-view focus, no page/card overflow, no booking mutation.

### Distinct missing cross-project UI case

Unique new `studio-source/service/tests/booking-manager-cross-project-conflict.browser.cjs` blob `714565a41836c804581be6a478572a0013af2712`. Same prior synthetic approved manager fixture precondition only; no new role/authority test. Actual same-Studio two fictional projects/share same roster and time. Project A confirmed, B overlapping matches actionable existing "Staff conflict with Project A ceremony … Change the time or crew", no second revision and B draft values retained. Explicit discard prompt opens current project A; reason cancellation preserves exact old history/time/crew/external reference, releases only recorded availability. Project B then confirmed in same interval; exact final history A rev1 confirmed, A rev2 cancelled with fictional reason, B rev1 confirmed. Zero page errors/outbound. `PLAYWRIGHT_CHROMIUM_EXECUTABLE=<pinned scratch Chromium> node --test studio-source/service/tests/booking-manager-cross-project-conflict.browser.cjs` **1/1 PASS 20.88s**, 26.45s process, exit0, no fail/skip/cancel. Four distinct actual current source local browser tests passed. Prior native 11/11 separate evidence retained, not rerun.

## Limits

No product source, config, schema, role, protected authorization, provider, real data, charge/refund, live grant or deployment change. No prior held #158 or new full runner. Existing explicit review flag is off by default, no hosted role acceptance, physical/AT/full text zoom or final release/DEV-09 acceptance. Owner cancellation policy means only recorded availability released; disputes/refunds remain separate. Independent G exact source/receipt review requested, not a repeat of protected operations. Remove only this test/evidence to roll back.
