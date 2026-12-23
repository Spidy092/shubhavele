PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS operator_fixture_case (
  id INTEGER PRIMARY KEY, tenant INTEGER NOT NULL CHECK(tenant>0),
  reference TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('open','review','closed')),
  revision INTEGER NOT NULL CHECK(revision>=1), updated_at INTEGER NOT NULL,
  UNIQUE(tenant, reference)
) STRICT;
CREATE TABLE IF NOT EXISTS operator_fixture_audit (
  id INTEGER PRIMARY KEY, case_id INTEGER NOT NULL REFERENCES operator_fixture_case(id),
  actor INTEGER NOT NULL, grant_id INTEGER NOT NULL, reason INTEGER NOT NULL, at INTEGER NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('read','transition')),
  command INTEGER, from_status TEXT, to_status TEXT, before_revision INTEGER NOT NULL, result_revision INTEGER NOT NULL,
  CHECK((action='read' AND command IS NULL AND from_status IS NULL AND to_status IS NULL) OR
        (action='transition' AND command>0 AND from_status IS NOT NULL AND to_status IS NOT NULL)),
  UNIQUE (case_id,actor,command)
) STRICT;
CREATE TRIGGER IF NOT EXISTS lock_operator_fixture_audit_update BEFORE UPDATE ON operator_fixture_audit
BEGIN SELECT RAISE(ABORT,'case audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS lock_operator_fixture_audit_delete BEFORE DELETE ON operator_fixture_audit
BEGIN SELECT RAISE(ABORT,'case audit is append-only'); END;
