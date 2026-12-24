"""Regression coverage for the Studio schema findings from Agent 3."""

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE))
from restore_sqlite import restore_disposable


class StudioMigrationIntegrity(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys=ON")
        # Seed old workspaces before the purchaser-activation migration.
        for file in sorted((SERVICE / "migrations").glob("*.sql")):
            self.db.executescript(file.read_text())
            if file.name.startswith("0001"):
                self.db.executescript("""
                    INSERT INTO photo_studios VALUES
                      ('s1','First','ref1','owner','team','now'),
                      ('s2','Second','ref2','other','team','now');
                    INSERT INTO photo_studio_memberships VALUES
                      ('s1','owner',1,'team','now'),('s1','staff',1,'team','now');
                    INSERT INTO photo_clients VALUES
                      ('c1','s1','Client','now'),('c2','s2','Other','now');
                    INSERT INTO photo_projects VALUES ('p1','s1','c1','Project','now');
                    INSERT INTO photo_galleries VALUES ('g1','s1','p1','Gallery','now');
                """)
        for file in sorted((SERVICE / "proposed").glob("*.sql")):
            self.db.executescript(file.read_text())

    def test_explicit_pause_state_and_restore(self):
        db = self.db
        event = "INSERT INTO photo_workspace_events(studio_id,revision,paused,actor) VALUES('s1',?,?,'team')"
        db.execute(event, (1, 1))
        db.execute(event, (2, 1))
        self.assertEqual(db.execute("SELECT * FROM photo_paused").fetchall(), [("s1",)])
        for sql in [
            "INSERT INTO photo_studio_memberships VALUES('s1','new',1,'team','now')",
            "UPDATE photo_studio_memberships SET active=1 WHERE subject='staff'",
        ]:
            with self.assertRaisesRegex(sqlite3.IntegrityError, "Workspace suspended"):
                db.execute(sql)
        db.execute("UPDATE photo_studio_memberships SET updated_at='revoked' WHERE subject='staff'")
        db.execute(event, (3, 0))
        self.assertEqual(db.execute("SELECT * FROM photo_paused").fetchall(), [])
        self.assertEqual(db.execute("SELECT subject,active FROM photo_studio_memberships ORDER BY subject").fetchall(),
                         [("owner", 1), ("staff", 0)])
        db.execute(event, (5, 1))
        with self.assertRaisesRegex(sqlite3.IntegrityError, "must advance"):
            db.execute(event, (4, 0))
        self.assertEqual(db.execute("SELECT * FROM photo_paused").fetchall(), [("s1",)])

    def test_directory_card_cannot_move_between_studios_or_targets(self):
        db = self.db
        db.execute("INSERT INTO photo_directory_cards VALUES('s1','client','c1',1,'{}',0)")
        for mutation in ["studio_id='s2'", "target='c2'", "kind='project'", "studio_id='s2',target='c2'"]:
            with self.assertRaisesRegex(sqlite3.IntegrityError, "Directory target unavailable"):
                db.execute("UPDATE photo_directory_cards SET " + mutation)
        db.execute("""INSERT INTO photo_directory_cards VALUES('s1','client','c1',2,'{"ok":true}',0)
            ON CONFLICT(studio_id,kind,target) DO UPDATE SET revision=excluded.revision,details=excluded.details""")
        self.assertEqual(db.execute("SELECT revision FROM photo_directory_cards").fetchone(), (2,))

    def test_proof_requires_matching_live_reservation(self):
        db = self.db
        db.execute("INSERT INTO photo_proof_allowances VALUES('s1','offer-one',20,unixepoch()+300)")
        publish = "INSERT INTO photo_proofs VALUES('s1','g1','asset','proofs/key',10)"
        with self.assertRaisesRegex(sqlite3.IntegrityError, "Proof charge unavailable"):
            db.execute(publish)
        db.execute("""INSERT INTO photo_proof_reservations
            (storage_key,studio_id,gallery_id,asset_id,actor,offer_version,byte_size)
            VALUES('proofs/key','s1','g1','asset','owner','offer-one',10)""")
        db.execute("UPDATE photo_proof_allowances SET offer_version='offer-two'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "Proof charge unavailable"):
            db.execute(publish)
        db.execute("UPDATE photo_proof_allowances SET offer_version='offer-one',max_bytes=9")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "Proof charge unavailable"):
            db.execute(publish)
        db.execute("UPDATE photo_proof_allowances SET max_bytes=10")
        db.execute(publish)
        self.assertEqual(db.execute("SELECT count(*) FROM photo_proof_reservations").fetchone(), (0,))
        self.assertEqual(db.execute("SELECT sum(byte_size) FROM photo_proofs").fetchone(), (10,))

    def test_dump_order_and_foreign_key_integrity(self):
        dump = "\n".join(self.db.iterdump())
        with sqlite3.connect(":memory:") as strict:
            strict.execute("PRAGMA foreign_keys=ON")
            with self.assertRaises(sqlite3.Error):
                strict.executescript(dump)
        with tempfile.TemporaryDirectory() as directory:
            good = Path(directory) / "good.sqlite"
            restore_disposable(dump, good)
            with sqlite3.connect(good) as restored:
                self.assertEqual(restored.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(restored.execute("SELECT id,client_id FROM photo_projects").fetchall(), [("p1","c1")])
            with self.assertRaises(FileExistsError):
                restore_disposable(dump, good)
            bad = Path(directory) / "bad.sqlite"
            poisoned = dump.replace("'p1','s1','c1'", "'p1','s1','missing'")
            self.assertNotEqual(dump, poisoned)
            with self.assertRaisesRegex(ValueError, "invalid foreign keys"):
                restore_disposable(poisoned, bad)
            self.assertFalse(bad.exists())
