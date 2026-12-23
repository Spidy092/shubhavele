"""Offline regression for the read-only customer TEST database postflight."""
from pathlib import Path
import sqlite3
import unittest

HERE = Path(__file__).resolve().parent
MIGRATIONS = HERE.parents[1] / "workers" / "application" / "migrations"
RECEIPT = (HERE / "d1-postflight.sql").read_text()


class CustomerTestSchemaReceipt(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute("CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY, name TEXT)")
        files = sorted(MIGRATIONS.glob("*.sql"))
        self.assertEqual(len(files), 4)
        for migration in files:
            self.db.executescript(migration.read_text())
            self.db.execute("INSERT INTO d1_migrations(name) VALUES (?)", (migration.name,))

    def receipt(self):
        self.db.execute("PRAGMA query_only = ON")
        self.addCleanup(self.db.execute, "PRAGMA query_only = OFF")
        reads = set()
        def authorize(action, a, b, database, source):
            if action == sqlite3.SQLITE_READ:
                reads.add(a)
                if a not in {"sqlite_master", "sqlite_schema"}:
                    return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK
        self.db.set_authorizer(authorize)
        try:
            rows = self.db.execute(RECEIPT).fetchall()
        finally:
            self.db.set_authorizer(None)
        self.assertTrue(reads)
        self.assertEqual(len(rows), 1)
        return rows[0]

    def test_exact_four_migrations_match_without_reading_application_rows(self):
        self.assertEqual(self.receipt(), ("MATCH", 0, 0, 0, 0))

    def test_old_postchecks_do_not_detect_missing_guard_but_receipt_does(self):
        self.db.execute("DROP INDEX one_open_payment_order")
        self.assertEqual(self.db.execute("SELECT count(*) FROM d1_migrations").fetchone(), (4,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM sqlite_schema WHERE type='table' AND name != 'd1_migrations'").fetchone(), (16,))
        self.assertEqual(self.db.execute("PRAGMA quick_check").fetchall(), [("ok",)])
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual(self.receipt(), ("STOP", 0, 1, 0, 0))

    def test_same_name_and_columns_without_uniqueness_stop(self):
        self.db.execute("DROP INDEX one_open_payment_order")
        self.db.execute("CREATE INDEX one_open_payment_order ON payment_orders(invitation_id) WHERE state IN ('creating','active','paid_pending')")
        self.assertEqual(self.receipt(), ("STOP", 0, 0, 1, 0))

    def test_same_name_unique_but_only_active_orders_stop(self):
        self.db.execute("DROP INDEX one_open_payment_order")
        self.db.execute("CREATE UNIQUE INDEX one_open_payment_order ON payment_orders(invitation_id) WHERE state='active'")
        self.assertEqual(self.receipt(), ("STOP", 0, 0, 1, 0))

    def test_extra_explicit_app_index_stops(self):
        self.db.execute("CREATE INDEX extra_local_fixture ON invitations(owner_id)")
        self.assertEqual(self.receipt(), ("STOP", 0, 0, 0, 1))

    def test_missing_app_table_without_its_own_named_index_stops(self):
        self.db.execute("DROP TABLE publication_live")
        self.assertEqual(self.receipt(), ("STOP", 1, 0, 0, 0))

    def test_empty_schema_stops(self):
        self.db.close()
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.assertEqual(self.receipt(), ("STOP", 16, 15, 0, 0))

if __name__ == "__main__":
    unittest.main()
