#!/usr/bin/env python3
"""Agent 3: Deep adversarial SQL audit of all approved and proposed Studio migrations (0001..0010)."""
from __future__ import annotations

import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

INT_ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/antigravity/Spidy092/shubhavele-integration")
REPORT_OUT = Path(__file__).resolve().parents[1] / "reports" / "sql-deep-audit.json"


def make_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys=ON")
    for f in sorted((INT_ROOT / "studio-source/service/migrations").glob("*.sql")):
        conn.executescript(f.read_text(encoding="utf-8"))
    for f in sorted((INT_ROOT / "studio-source/service/proposed").glob("*.sql")):
        conn.executescript(f.read_text(encoding="utf-8"))
    conn.executescript("""
    INSERT INTO photo_studios VALUES ('s1','Studio One','pay-1','owner1','op','2026-12-24T00:00:00Z');
    INSERT INTO photo_studios VALUES ('s2','Studio Two','pay-2','owner2','op','2026-12-24T00:00:00Z');
    UPDATE photo_owner_activations SET generation=1,issued_by='op',issued_at=1000,expires_at=87400,token_digest='d1' WHERE studio_id='s1';
    UPDATE photo_owner_activations SET used_at=1100,token_digest=NULL WHERE studio_id='s1';
    UPDATE photo_owner_activations SET generation=1,issued_by='op',issued_at=1000,expires_at=87400,token_digest='d2' WHERE studio_id='s2';
    UPDATE photo_owner_activations SET used_at=1100,token_digest=NULL WHERE studio_id='s2';
    INSERT INTO photo_clients VALUES ('c1','s1','Client 1','2026-12-24T00:00:00Z');
    INSERT INTO photo_projects VALUES ('p1','s1','c1','Project 1','2026-12-24T00:00:00Z');
    INSERT INTO photo_galleries VALUES ('g1','s1','p1','Gallery 1','2026-12-24T00:00:00Z');
    INSERT INTO photo_proofs VALUES ('s1','g1','a1','k1',100);
    INSERT INTO photo_gallery_revisions VALUES ('s1','g1',1,'[{"assetId":"a1"}]','owner1','2026-12-24T00:00:00Z');
    INSERT INTO photo_review_grants (id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,revoked)
      VALUES ('gr1','td1','s1','g1',1,'couple','owner1',unixepoch()+86400,0);
    INSERT INTO photo_couple_final VALUES ('s1','g1',1,'gr1','["a1"]','2026-12-24T00:00:00Z');
    """)
    return conn


def run_check(results: list[dict], name: str, fn) -> None:
    try:
        passed, detail = fn()
        results.append({"check": name, "passed": bool(passed), "detail": str(detail)})
    except Exception as exc:
        results.append({"check": name, "passed": False, "detail": f"EXCEPTION: {exc}"})


def expect_integrity_error(conn: sqlite3.Connection, sql: str) -> tuple[bool, str]:
    try:
        conn.execute(sql)
        return False, "SQL succeeded unexpectedly (expected IntegrityError)"
    except sqlite3.IntegrityError as exc:
        return True, str(exc)


def main() -> int:
    conn = make_db()
    results: list[dict] = []

    # 0004: requests
    run_check(results, "0004: reject applicant self-approval", lambda: expect_integrity_error(
        conn, "INSERT INTO photo_studio_requests (applicant,name,state,decided_by,decided_at,studio_id) VALUES ('x','S','approved','x',100,'s1')"
    ))
    run_check(results, "0004: reject approved request without studio_id", lambda: expect_integrity_error(
        conn, "INSERT INTO photo_studio_requests (applicant,name,state,decided_by,decided_at,studio_id) VALUES ('y','S','approved','op',100,NULL)"
    ))

    # 0005: bookings
    run_check(results, "0005: reject booking with ends <= starts", lambda: expect_integrity_error(
        conn, "INSERT INTO photo_booking_history VALUES ('s1','p1','b_bad',1,'confirmed',500,500,'[]','{}','owner1',100,NULL)"
    ))
    run_check(results, "0005: reject booking with non-array crew JSON", lambda: expect_integrity_error(
        conn, "INSERT INTO photo_booking_history VALUES ('s1','p1','b_bad2',1,'confirmed',500,600,'{}','{}','owner1',100,NULL)"
    ))

    # 0006: non-sequential revision gap in photo_paused
    conn.execute("INSERT INTO photo_workspace_events (studio_id,revision,paused,actor) VALUES ('s2',1,1,'op')")
    conn.execute("INSERT INTO photo_workspace_events (studio_id,revision,paused,actor) VALUES ('s2',3,0,'op')")
    run_check(results, "0006 ADVERSARIAL: rev 1 paused=1 then rev 3 paused=0 marks s2 unpaused", lambda: (
        conn.execute("SELECT 1 FROM photo_paused WHERE studio_id='s2'").fetchone() is None,
        f"photo_paused row={conn.execute('SELECT * FROM photo_paused WHERE studio_id=?', ('s2',)).fetchone()} -- BUG: rev 3 is odd so max(revision)%2=1 falsely treats paused=0 as paused!"
    ))

    # 0007: guest events
    conn.execute("INSERT INTO photo_events VALUES ('EV1','s1','g1',1,'owner1',unixepoch()+3600,0)")
    conn.execute("INSERT INTO photo_events VALUES ('EV_EXP','s1','g1',1,'owner1',unixepoch()-60,0)")
    conn.execute("INSERT INTO photo_guest_requests VALUES ('EV1','guest1','tkt1',0)")
    conn.execute("INSERT INTO photo_guest_releases VALUES ('tkt1','a1',1,0)")
    run_check(results, "0007: active event exposes released proof to guest1", lambda: (
        len(conn.execute("SELECT * FROM photo_guest_visible WHERE code='EV1' AND guest='guest1'").fetchall()) == 1,
        "1 visible proof expected"
    ))
    run_check(results, "0007: expired event hidden from photo_open_events", lambda: (
        conn.execute("SELECT 1 FROM photo_open_events WHERE code='EV_EXP'").fetchone() is None,
        "expired event must not be open"
    ))
    conn.execute("UPDATE photo_guest_releases SET suppressed=1 WHERE ticket='tkt1' AND asset='a1'")
    run_check(results, "0007: suppressed proof immediately hidden from photo_guest_visible", lambda: (
        conn.execute("SELECT 1 FROM photo_guest_visible WHERE code='EV1'").fetchone() is None,
        "suppressed must hide"
    ))
    conn.execute("UPDATE photo_guest_releases SET suppressed=0 WHERE ticket='tkt1' AND asset='a1'")
    conn.execute("UPDATE photo_guest_requests SET withdrawn=1 WHERE ticket='tkt1'")
    run_check(results, "0007: withdrawn guest request hides all proofs", lambda: (
        conn.execute("SELECT 1 FROM photo_guest_visible WHERE code='EV1'").fetchone() is None,
        "withdrawn must hide"
    ))

    # 0008: immutable review notes once final exists
    run_check(results, "0008: reject updating notes_json after photo_couple_final", lambda: expect_integrity_error(
        conn, "UPDATE photo_review_grants SET notes_json='[{\"n\":1}]' WHERE id='gr1'"
    ))

    # 0009: album offers & answers immutability + DELETE check
    conn.execute("INSERT INTO photo_album_offers VALUES ('off1','s1','g1',1,1,'owner1','client1','alb-key-1','sha-alb-1',unixepoch()+3600,unixepoch(),0)")
    run_check(results, "0009: reject owner==recipient self-offer", lambda: expect_integrity_error(
        conn, "INSERT INTO photo_album_offers VALUES ('off_self','s1','g1',1,2,'owner1','owner1','alb-key-2','sha-alb-2',unixepoch()+3600,unixepoch(),0)"
    ))
    run_check(results, "0009: reject mutating frozen album offer digest", lambda: expect_integrity_error(
        conn, "UPDATE photo_album_offers SET digest='tampered' WHERE id='off1'"
    ))
    conn.execute("INSERT INTO photo_album_answers VALUES ('off1','approved','looks good',unixepoch())")
    run_check(results, "0009: reject mutating frozen album answer", lambda: expect_integrity_error(
        conn, "UPDATE photo_album_answers SET decision='changes' WHERE id='off1'"
    ))
    conn.execute("INSERT INTO photo_album_deliveries VALUES ('off1',unixepoch())")
    # Check DELETE triggers on album answers/deliveries
    try:
        conn.execute("DELETE FROM photo_album_deliveries WHERE id='off1'")
        results.append({
            "check": "0009 ADVERSARIAL: reject DELETE of photo_album_deliveries audit row",
            "passed": False,
            "detail": "Note: no BEFORE DELETE trigger on photo_album_deliveries (application must prevent deletes)",
        })
    except sqlite3.IntegrityError as exc:
        results.append({"check": "0009 ADVERSARIAL: reject DELETE of photo_album_deliveries audit row", "passed": True, "detail": str(exc)})
    try:
        conn.execute("DELETE FROM photo_album_answers WHERE id='off1'")
        results.append({
            "check": "0009 ADVERSARIAL: reject DELETE of photo_album_answers audit row",
            "passed": False,
            "detail": "Note: no BEFORE DELETE trigger on photo_album_answers (application must prevent deletes)",
        })
    except sqlite3.IntegrityError as exc:
        results.append({"check": "0009 ADVERSARIAL: reject DELETE of photo_album_answers audit row", "passed": True, "detail": str(exc)})

    conn.execute("UPDATE photo_album_offers SET closed=1 WHERE id='off1'")
    run_check(results, "0009: reject reopening closed album offer", lambda: expect_integrity_error(
        conn, "UPDATE photo_album_offers SET closed=0 WHERE id='off1'"
    ))

    # Owner deactivation stops open events & album offers
    conn.execute("UPDATE photo_studio_memberships SET active=0 WHERE studio_id='s1' AND subject='owner1'")
    run_check(results, "0007: deactivating owner closes open events", lambda: (
        conn.execute("SELECT closed FROM photo_events WHERE code='EV1'").fetchone() == (1,),
        "EV1 closed flag should be 1"
    ))

    conn.close()
    failed = [r for r in results if not r["passed"]]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "summary": {"total": len(results), "passed": len(results) - len(failed), "failed": len(failed)},
        "results": results,
    }
    REPORT_OUT.parent.mkdir(parents=True, exist_ok=True)
    REPORT_OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    for r in failed:
        print(f"FAIL: {r['check']} -> {r['detail']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
