"""Validate a trusted Studio SQLite dump in a new, disposable local database."""

import argparse
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path


def restore_disposable(dump, destination):
    path = Path(destination)
    if os.path.lexists(path):
        raise FileExistsError(path)
    # Keep incomplete state private, then publish in one non-overwriting step.
    with tempfile.TemporaryDirectory(prefix=".studio-restore-", dir=path.parent) as temporary:
        scratch = Path(temporary) / "candidate.sqlite"
        with closing(sqlite3.connect(scratch, autocommit=True)) as db:
            # SQLite dumps can emit child rows before their parents.
            db.execute("PRAGMA foreign_keys=OFF")
            db.executescript(dump)
            if db.in_transaction:
                raise ValueError("Backup transaction did not finish")
            db.execute("PRAGMA foreign_keys=ON")
            if db.execute("PRAGMA foreign_keys").fetchone() != (1,):
                raise ValueError("Foreign-key enforcement did not resume")
            if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise ValueError("SQLite integrity check failed")
            if db.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Studio backup contains invalid foreign keys")
            # A trusted rendered dump should leave no live sidecar files.
            if db.execute("PRAGMA journal_mode=DELETE").fetchone() != ("delete",):
                raise ValueError("Could not finalize the restored SQLite file")
        scratch.chmod(0o600)
        os.link(scratch, path)



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trusted_dump", type=Path)
    parser.add_argument("new_disposable_database", type=Path)
    args = parser.parse_args()
    restore_disposable(
        args.trusted_dump.read_text(encoding="utf-8"), args.new_disposable_database
    )
    print("Disposable restore passed integrity_check and foreign_key_check.")
