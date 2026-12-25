# REQ-127 · current-main existing owner recovery acceptance evidence (25 Dec 2026)

Current source main `fce16766601d9a1fd781a1945da85f953811ef12` after #176/#177; #111 reservation [8065812305](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8065812305). D16-A remains the explicit 22 December owner instruction: verified Studio purchase precedes team-issued owner activation, single use and 24-hour expiry, replacement invalidates the prior link, link expiry does not expire an activated account, direct customer signup stays separate. Historical [owner recovery evidence](2026-12-23-studio-owner-activation-recovery.md) and [AT-G01 local acceptance](2026-12-23-at-g01-native-studio-activation.md) cover broader historical checks separately. This receipt reruns one ordinary existing functional case on freshly pinned merged source; no new product code, test, permission logic, role, activation policy, provider or deployment change.

## Exact local test receipt

Node v24.24.0; the service lockfile is identical to the previously installed pinned local Miniflare dependencies. Playwright/Chromium from the same earlier locked isolated install, reused read-only. Current worker/desk exact merged #177 source. Twelve tracked source, dependency and test files copied into a separate disposable fixture and SHA-verified against current main:

| service-relative file | Git blob SHA |
| --- | --- |
| `worker.mjs` | `a1e13c2aaed5e42a015be039ea1ec1222fd523c1` |
| `review.mjs` | `18b64ee9a388b0cfc1ac6ea8f35d580b3c46a786` |
| `images.mjs` | `6574fdbe72730fd977e8beac24663d1ef75e5ce7` |
| `recipient.mjs` | `6bbd3866f7fe36f44696a284544dd51b7cbdbc48` |
| `desk.mjs` | `18d5fefa0bd09fa41db9c68a0c5fb6259225ca28` |
| `owner-activation.mjs` | `34061a6ecd16aa7ca244ac05e111401f12077693` |
| `migrations/0001_photo_studio.sql` | `8b2f81ded38650248224e02b9accf7511ee123d8` |
| `migrations/0002_private_review.sql` | `a07d6d4f78bc1e9085e6fae2292de42647495b9f` |
| `migrations/0003_owner_activation.sql` | `70c976da51867ce052f419e6a2ce8d4101340054` |
| `package.json` | `d536c717830abd5fee70c5092afdd89ee87a80af` |
| `package-lock.json` | `6652aa2f7ab76dc78d205a0915978eaccd1ffa27` |
| `tests/owner-activation-recovery.browser.cjs` | `5638ca532b5b1aafb544525b6b4116905a36c2c4` |

Run unchanged existing test only from service directory:

```sh
CHROME_BINARY=/path/to/pinned/local/chromium node --test tests/owner-activation-recovery.browser.cjs
```

**PASS 1/1**, 9.010s test, 16.047s process, exit 0, 0 failed / skipped / cancelled. Loopback Miniflare native disposable D1/R2, existing fictional identity-service adapter, fixture purchase/operator/owner only; existing test's deny-egress service and browser request interception. No real personal data or real operator/purchase/identity, external provider, hosted route or external network service; no raw link or secret retained or published.

The existing approved-product flow in the test explicitly prepares/issues for the fictional verified purchase and activates by the fixture owner's keyboard. The local native activation commits once; the test discards the successful response. UI correctly presents an uncertain result, does not falsely claim success, moves keyboard focus to the existing Desk link; keyboard activation opens the intended Gallery delivery workspace. Existing assertions confirm precisely one consume request in the browser and issue/consume audit rows for that same fixture workspace, the expected one fixture membership, no extra write, no page errors or outside requests. No extra security-probe/role or bypass test, no new fixture logic or production test behavior and no live operation.

## What this does NOT establish

This is one existing current-source functional owner recovery acceptance subset, not a new full AT-G01/REQ-127 approval or hosted acceptance. The broader historical AT-G01 fixture and historical companion team-access case have not been rerun in this lane. Current full project build, live provider/identity, exact authorized fulfilment actor and actual verified qualifying Studio purchase, private approved delivery channel, expiry/replacement/role separation on the deployed service, production storage and policy, and formal release/role/visual acceptance remain outside this receipt. Keep new onboarding closed unless the authorized controller verifies the existing approved end-to-end requirements and hosted prerequisites; never infer permission from a local fictional row. No shared source, test, migration, settings, register or held workflow changed. Remove this one evidence file to roll back. Independent factual source/receipt review requested; no self-certified acceptance.
