# Customer TEST D1: operator handoff

This handoff is for the isolated `test/customer-cloudflare` release reviewed at `7bb20887432fa93561321f9ac2e7cad50707ee12`. Do not run it from `main`, the owner pilot, or Photo Studio. It does not authorize a Worker upload or deployment.

### 1. Local gate and read-only selection

From the reviewed checkout root, run:

```sh
node deploy/customer-staging/migration-preflight.mjs
node --test deploy/customer-staging/migration-preflight.test.mjs
```

In Cloudflare's D1 Dashboard, an authorized operator selects the correct account and **`shubhavele-customer-staging`**, then matches its **full UUID** against `wrangler.jsonc` (including the final `05cf0f9c`). Confirm binding `DB` and migrations directory `workers/application/migrations`. In this exact database's Console, run the first metadata query below. Run the second only if the first lists `d1_migrations`.

```sql
SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name;
SELECT id, name, applied_at FROM d1_migrations ORDER BY id;
```

Proceed only for an empty database or a clean prefix of the exact filenames below whose schema matches that prefix. If all four already match, do not reapply. Any unexpected table, missing migration table, or inconsistent ledger/schema on a nonempty database is a stop. Do not inspect app data, import files through Console, or hand-write ledger rows. Wrangler 4.173.1 can create `d1_migrations` even on `migrations list`; the SQL above is the read-only precheck.

### 2. Numbered apply (authorized operator only)

Use the repository's lockfile-pinned Wrangler **4.173.1** from the reviewed checkout. These commands are for the operator's authorized machine, not this local preflight. Run interactively, with no force/yes flags, no automatic CI migrations, and no credential sharing. Stop if the target or pending files differ.

```sh
./node_modules/.bin/wrangler --version
./node_modules/.bin/wrangler d1 migrations list shubhavele-customer-staging --remote --config ./wrangler.jsonc
./node_modules/.bin/wrangler d1 migrations apply shubhavele-customer-staging --remote --config ./wrangler.jsonc
./node_modules/.bin/wrangler d1 migrations list shubhavele-customer-staging --remote --config ./wrangler.jsonc
```

Confirm the apply prompt only for the expected remaining filenames. If the pinned CLI cannot reach Cloudflare, ask one thing: **“May your authorized Cloudflare operator run this one numbered migration on the verified customer TEST database from an approved machine and return only the ledger and schema results?”** Keep the step on hold without that confirmation and receipt; do not request a token or fall back to manual SQL.

### 3. Verify, then hold the Worker step

Require no pending migrations, one ordered ledger row per exact file, and all 16 application tables:

| Ledger filename | Tables |
| --- | --- |
| `0001_auth.sql` | `user`, `session`, `account`, `verification`, `auth_rate_windows`, `auth_email_outbox` |
| `0002_invitations.sql` | `invitations`, `revisions`, `media`, `preview_grants`, `reconciliation_cooldowns` |
| `0003_payments.sql` | `payment_orders`, `payment_captures`, `entitlements` |
| `0004_publication.sql` | `publication_jobs`, `publication_live` |

Repeat the metadata queries. After all four files are present, run the single read-only [index and table postflight](./d1-postflight.sql) in that same TEST database's Console. It only reads schema metadata. Require one row: `MATCH, 0, 0, 0, 0` (missing tables, missing named indexes, changed named indexes, extra named indexes). It checks all 15 explicit indexes on the 16 application tables, including the unique open-checkout guard; a correct ledger and table count alone would not detect a missing or weakened index. The check compares stored index definitions, ignoring CRLF vs LF only. `STOP` or a query error requires inspection; even a formatting difference is not permission to repair or reapply automatically. This is not a proof of all column constraints, permissions, app behavior, or the target account's identity.

For an offline rehearsal against the reviewed files, run `python3 deploy/customer-staging/d1-postflight.test.py` from the checkout root. No credentials or network are used.

Then check `PRAGMA quick_check;` returns `ok` and `PRAGMA foreign_key_check;` returns no rows. Report the verified TEST target, reviewed release SHA, pending count, ledger names and schema checks only. Keep Worker upload/promotion on hold for separate review and keep checkout, auth writes and provider traffic disabled. A healthy read-only Worker smoke test is not proof of a D1 migration.

A failed numbered file rolls back; previously successful files stay applied. On failure or uncertain output, re-read schema and ledger before retrying. Rolling back Worker code does not roll back D1. D1 Time Travel is an in-place destructive restore, not an automatic fallback; it requires separate approval for this exact TEST database.

[Cloudflare migrations and ledger](https://developers.cloudflare.com/d1/reference/migrations/) · [D1 CLI rollback behavior](https://developers.cloudflare.com/d1/cli-commands/#d1-migrations-apply) · [D1 SQL checks](https://developers.cloudflare.com/d1/sql-api/sql-statements/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
