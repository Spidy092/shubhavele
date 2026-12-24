#!/usr/bin/env python3
"""Agent 3: Database migration, trigger, constraint, and SQLite dump/restore validator.

Validates:
1. Application D1 migrations (0001..0006) in isolated in-memory SQLite.
2. Studio D1 approved migrations (0001..0003) + proposed migrations (0004..0010) separately.
3. Dump/restore round-trip integrity and foreign_key_check.
4. Adversarial SQLite trigger edge-case tests including:
   - proposed/0006_studio_operations.sql: photo_paused parity bug check
   - proposed/0006_studio_operations.sql: revoked member not restored on resume
   - proposed/0004_studio_requests.sql: immutability of decided requests
   - proposed/0005_booking_history.sql: immutable booking history & cancellation reason check
   - proposed/0009_album_delivery.sql: frozen proof & immutable decision checks
   - proposed/0010_directory.sql: cross-tenant target guard check
   - application/0006_commerce.sql: unique reference & JSON validity check
"""
from __future__ import annotations

import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

INTEGRATION_ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/antigravity/Spidy092/shubhavele-integration")
REPORT_OUT = Path(__file__).resolve().parents[1] / "reports" / "db-migration-report.json"


def expect_fail(conn: sqlite3.Connection, sql: str, label: str, results: list[dict]) -> bool:
    try:
        conn.execute(sql)
        results.append({"test": label, "passed": False, "detail": "Expected IntegrityError but SQL succeeded"})
        return False
    except sqlite3.IntegrityError as exc:
        results.append({"test": label, "passed": True, "detail": str(exc)})
        return True


def dump_restore_check(conn: sqlite3.Connection, label: str, results: list[dict]) -> None:
    tables = [
        r[0]
        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    ]
    dump = "\n".join(conn.iterdump())
    raw_ok = False
    raw_err = ""
    raw_clone = sqlite3.connect(":memory:")
    raw_clone.execute("PRAGMA foreign_keys=ON")
    try:
        raw_clone.executescript(dump)
        raw_ok = True
    except sqlite3.Error as exc:
        raw_err = str(exc)
    finally:
        raw_clone.close()
    results.append({
        "test": f"{label}: dump/restore raw order (FK=ON)",
        "passed": raw_ok,
        "detail": "ok" if raw_ok else f"Requires FK=OFF / ordered restore: {raw_err}",
    })

    clone = sqlite3.connect(":memory:")
    clone.execute("PRAGMA foreign_keys=OFF")
    clone.executescript(dump)
    clone.execute("PRAGMA foreign_keys=ON")
    ic = list(clone.execute("PRAGMA integrity_check"))
    fk = list(clone.execute("PRAGMA foreign_key_check"))
    mismatch = []
    for t in tables:
        orig_rows = list(conn.execute(f'SELECT * FROM "{t}"'))
        clone_rows = list(clone.execute(f'SELECT * FROM "{t}"'))
        if orig_rows != clone_rows:
            mismatch.append(t)
    clone.close()
    ok = (ic == [("ok",)]) and not fk and not mismatch
    results.append({
        "test": f"{label}: dump/restore round-trip with FK=OFF during load ({len(tables)} tables)",
        "passed": ok,
        "detail": f"integrity={ic}, fk_errors={fk}, mismatches={mismatch}",
    })


def validate_app_db(root: Path) -> dict:
    results: list[dict] = []
    mig_dir = root / "workers" / "application" / "migrations"
    files = sorted(mig_dir.glob("*.sql"))
    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys=ON")
    for f in files:
        conn.executescript(f.read_text(encoding="utf-8"))
        results.append({"test": f"app migration applied: {f.name}", "passed": True, "detail": "ok"})

    tables = [
        r[0]
        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    ]
    results.append({
        "test": "app schema integrity_check",
        "passed": list(conn.execute("PRAGMA integrity_check")) == [("ok",)],
        "detail": f"{len(tables)} tables",
    })

    # Test 0005_hosting.sql bounds
    conn.execute("INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES ('u1','A','a@test.invalid',1,1000,1000)")
    conn.execute("INSERT INTO invitations VALUES ('i1','u1','public','naadu','{}',1,1,1)")
    conn.execute("INSERT INTO revisions VALUES ('r1','i1',1,'{}',1000)")
    expect_fail(
        conn,
        "INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,hosting_days) "
        "VALUES ('o_bad','i1','r1',100,'INR','cashfree_sandbox','k1','creating',1000,2000,0)",
        "app 0005_hosting: reject hosting_days=0",
        results,
    )
    expect_fail(
        conn,
        "INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,hosting_days) "
        "VALUES ('o_bad2','i1','r1',100,'INR','cashfree_sandbox','k2','creating',1000,2000,36501)",
        "app 0005_hosting: reject hosting_days=36501",
        results,
    )
    expect_fail(
        conn,
        "INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,hosting_days) "
        "VALUES ('o_bad3','i1','r1',100,'INR','mock_prod','k3','creating',1000,2000,30)",
        "app 0003_payments: reject unauthorized provider value",
        results,
    )

    # Test 0006_commerce.sql constraints
    conn.execute(
        "INSERT INTO commerce_events VALUES (1,'draft','op1','seed','test-v1','test-ref-1','{\"amountPaisa\":10000,\"days\":30}',1000)"
    )
    expect_fail(
        conn,
        "INSERT INTO commerce_events VALUES (2,'draft','op1','dup ref','test-v2','test-ref-1','{}',1001)",
        "app 0006_commerce: reject duplicate reference",
        results,
    )
    expect_fail(
        conn,
        "INSERT INTO commerce_events VALUES (3,'draft','op1','bad json','test-v3',NULL,'not-json',1002)",
        "app 0006_commerce: reject invalid JSON terms",
        results,
    )
    expect_fail(
        conn,
        "INSERT INTO commerce_events VALUES (4,'unknown_action','op1','bad action','test-v4',NULL,'{}',1003)",
        "app 0006_commerce: reject unknown action",
        results,
    )

    dump_restore_check(conn, "application", results)
    conn.close()
    return {"database": "application", "migrations": [f.name for f in files], "table_count": len(tables), "results": results}


def validate_studio_db(root: Path) -> dict:
    results: list[dict] = []
    mig_dir = root / "studio-source" / "service" / "migrations"
    prop_dir = root / "studio-source" / "service" / "proposed"
    approved_files = sorted(mig_dir.glob("*.sql"))
    proposed_files = sorted(prop_dir.glob("*.sql"))

    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys=ON")
    for f in approved_files:
        conn.executescript(f.read_text(encoding="utf-8"))
        results.append({"test": f"studio approved migration applied: {f.name}", "passed": True, "detail": "ok"})
    for f in proposed_files:
        conn.executescript(f.read_text(encoding="utf-8"))
        results.append({"test": f"studio proposed migration applied: {f.name}", "passed": True, "detail": "ok"})

    tables = [
        r[0]
        for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    ]

    # Seed two studios
    conn.executescript("""
    INSERT INTO photo_studios VALUES ('s1','Studio One','pay-s1','owner1','op','2026-12-24T00:00:00Z');
    INSERT INTO photo_studios VALUES ('s2','Studio Two','pay-s2','owner2','op','2026-12-24T00:00:00Z');
    UPDATE photo_owner_activations SET generation=1,issued_by='op',issued_at=1000,expires_at=87400,token_digest='d1' WHERE studio_id='s1';
    UPDATE photo_owner_activations SET used_at=1100,token_digest=NULL WHERE studio_id='s1';
    UPDATE photo_owner_activations SET generation=1,issued_by='op',issued_at=1000,expires_at=87400,token_digest='d2' WHERE studio_id='s2';
    UPDATE photo_owner_activations SET used_at=1100,token_digest=NULL WHERE studio_id='s2';
    INSERT INTO photo_studio_memberships VALUES ('s1','staff1',1,'owner1','2026-12-24T00:00:00Z');
    INSERT INTO photo_studio_memberships VALUES ('s1','staff2',1,'owner1','2026-12-24T00:00:00Z');
    INSERT INTO photo_clients VALUES ('c1','s1','Client One','2026-12-24T00:00:00Z');
    INSERT INTO photo_projects VALUES ('p1','s1','c1','Project One','2026-12-24T00:00:00Z');
    """)

    # 1. Proposed 0004: studio requests immutability
    conn.execute("INSERT INTO photo_studio_requests (applicant,name) VALUES ('app1','New Studio')")
    expect_fail(conn, "INSERT INTO photo_studio_requests (applicant,name) VALUES ('app1','Dup Pending')", "studio 0004: reject duplicate pending request", results)
    conn.execute("UPDATE photo_studio_requests SET state='withdrawn',decided_by='app1',decided_at=2000 WHERE applicant='app1'")
    expect_fail(conn, "UPDATE photo_studio_requests SET state='approved',decided_by='op',studio_id='s1' WHERE applicant='app1'", "studio 0004: reject modifying withdrawn request", results)
    expect_fail(conn, "DELETE FROM photo_studio_requests WHERE applicant='app1'", "studio 0004: reject deleting request history", results)

    # 2. Proposed 0005: booking history immutability & cancel reason
    expect_fail(
        conn,
        "INSERT INTO photo_booking_history VALUES ('s1','p1','b1',1,'cancelled',100,200,'[]','{}','owner1',100,NULL)",
        "studio 0005: reject cancelled booking without reason",
        results,
    )
    conn.execute("INSERT INTO photo_booking_history VALUES ('s1','p1','b1',1,'confirmed',100,200,'[\"staff1\"]','{}','owner1',100,NULL)")
    expect_fail(conn, "DELETE FROM photo_booking_history WHERE booking_id='b1'", "studio 0005: reject deleting booking history", results)
    expect_fail(conn, "UPDATE photo_booking_history SET state='cancelled',reason='test' WHERE booking_id='b1'", "studio 0005: reject mutating booking history", results)

    # 3. Proposed 0006: pause/resume & revoked staff stays revoked
    conn.execute("UPDATE photo_studio_memberships SET active=0,updated_at='2026-12-24T01:00:00Z' WHERE studio_id='s1' AND subject='staff2'")
    conn.execute("INSERT INTO photo_workspace_events (studio_id,revision,paused,actor) VALUES ('s1',1,1,'op')")
    paused_after_1 = conn.execute("SELECT studio_id FROM photo_paused WHERE studio_id='s1'").fetchone()
    results.append({
        "test": "studio 0006: pause at revision 1 marks studio paused",
        "passed": paused_after_1 is not None,
        "detail": f"photo_paused row={paused_after_1}",
    })
    active_during_pause = conn.execute("SELECT subject FROM photo_studio_memberships WHERE studio_id='s1' AND active=1").fetchall()
    results.append({
        "test": "studio 0006: pause deactivates all active members",
        "passed": active_during_pause == [],
        "detail": f"active={active_during_pause}",
    })
    expect_fail(
        conn,
        "INSERT INTO photo_studio_memberships VALUES ('s1','staff3',1,'owner1','2026-12-24T02:00:00Z')",
        "studio 0006: reject new member insert while paused",
        results,
    )
    conn.execute("INSERT INTO photo_workspace_events (studio_id,revision,paused,actor) VALUES ('s1',2,0,'op')")
    active_after_resume = sorted(r[0] for r in conn.execute("SELECT subject FROM photo_studio_memberships WHERE studio_id='s1' AND active=1").fetchall())
    results.append({
        "test": "studio 0006: resume restores previously active members, keeps staff2 revoked",
        "passed": active_after_resume == ["owner1", "staff1"],
        "detail": f"active_after_resume={active_after_resume}",
    })

    # ADVERSARIAL TEST: What if two consecutive paused=1 events are inserted (revision 3 paused=1, revision 4 paused=1)?
    conn.execute("INSERT INTO photo_workspace_events (studio_id,revision,paused,actor) VALUES ('s2',1,1,'op')")
    conn.execute("INSERT INTO photo_workspace_events (studio_id,revision,paused,actor) VALUES ('s2',2,1,'op')")
    s2_in_paused_view = conn.execute("SELECT studio_id FROM photo_paused WHERE studio_id='s2'").fetchone()
    results.append({
        "test": "studio 0006 ADVERSARIAL: photo_paused view reflects actual paused=1 even when max(revision) is even (2)",
        "passed": s2_in_paused_view is not None,
        "detail": f"EXPECTED s2 in photo_paused (latest row paused=1, rev=2); GOT {s2_in_paused_view} -- BUG: view uses max(revision)%2=1 instead of latest paused column!",
    })

    # 4. Proposed 0010: cross-tenant directory target guard + update check
    expect_fail(
        conn,
        "INSERT INTO photo_directory_cards (studio_id,kind,target,revision,details) VALUES ('s2','client','c1',1,'{}')",
        "studio 0010: reject cross-tenant client card insert",
        results,
    )
    conn.execute("INSERT INTO photo_directory_cards (studio_id,kind,target,revision,details) VALUES ('s1','client','c1',1,'{\"note\":\"ok\"}')")
    # Adversarial UPDATE check: can a row be repointed to another studio's target via UPDATE?
    try:
        conn.execute("UPDATE photo_directory_cards SET studio_id='s2' WHERE studio_id='s1' AND kind='client' AND target='c1'")
        results.append({
            "test": "studio 0010 ADVERSARIAL: reject UPDATE repointing directory card to foreign studio_id",
            "passed": False,
            "detail": "BUG: photo_card_target trigger only fires BEFORE INSERT, not BEFORE UPDATE; UPDATE succeeded and created cross-tenant card ('s2','client','c1')!",
        })
    except sqlite3.IntegrityError as exc:
        results.append({
            "test": "studio 0010 ADVERSARIAL: reject UPDATE repointing directory card to foreign studio_id",
            "passed": True,
            "detail": str(exc),
        })

    dump_restore_check(conn, "studio", results)
    conn.close()
    return {
        "database": "studio",
        "approved_migrations": [f.name for f in approved_files],
        "proposed_migrations": [f.name for f in proposed_files],
        "table_count": len(tables),
        "results": results,
    }


def main() -> int:
    app_res = validate_app_db(INTEGRATION_ROOT)
    studio_res = validate_studio_db(INTEGRATION_ROOT)
    all_results = app_res["results"] + studio_res["results"]
    failed = [r for r in all_results if not r["passed"]]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "integration_root": str(INTEGRATION_ROOT),
        "summary": {
            "total_checks": len(all_results),
            "passed": len(all_results) - len(failed),
            "failed": len(failed),
        },
        "databases": [app_res, studio_res],
    }
    REPORT_OUT.parent.mkdir(parents=True, exist_ok=True)
    REPORT_OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    for r in failed:
        print(f"FAIL: {r['test']} -> {r['detail']}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
