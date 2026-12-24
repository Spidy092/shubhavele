# Disposable Studio database recovery

Use Python 3.12 or later. Capture a consistent SQLite dump from the dedicated local Studio database using SQLite’s backup API or a quiesced disposable copy. Treat the dump as trusted SQL and keep it outside the repository. Restore to a fresh path.

```sh
python3 studio-source/service/restore_sqlite.py /tmp/studio-fixture.sql /tmp/studio-restored.sqlite
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s studio-source/service/tests -p test_migration_integrity.py
```

A raw SQLite dump can emit child tables and rows before their parents. The helper turns foreign keys off only on its new restore connection, loads the trusted dump, verifies that the transaction finished, turns foreign keys on, then requires a clean integrity check and foreign-key check. It refuses an existing destination and publishes the validated, owner-readable file in one step. Failed output stays private and is removed. SQLite foreign-key settings are per connection. Every subsequent writer must enable them.

The fixture applies Studio migrations 0001–0003 and proposed 0004 onward and checks the restored project-to-client relationship. A deliberately orphaned fixture fails validation. This is a database-only drill. Hosted D1 export/import, R2 byte integrity, reconciliation against the latest revocation or deletion ledger, and separate verification before serving traffic remain required for any operational restore. This helper accepts only trusted local fixture exports.

The separate replay regression opens a backup taken before revocation. It keeps that fixture offline, applies a later suspension, individual staff revocation and workspace restoration from the trusted source sequence, then reopens the result. The former staff account, review pass, guest gallery and approved PDF access all remain closed. The delivery record remains in history. The CLI validates structural integrity only. It does not discover or replay a production revocation journal.
