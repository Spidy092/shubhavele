-- Dedicated operator-access D1 ONLY. Adds opt-in native read-only scope, no seeded operator.
CREATE TABLE operator_native_dashboard_scopes (
  subject TEXT PRIMARY KEY REFERENCES operator_subjects(subject),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL CHECK (granted_at > 0),
  revoked_at INTEGER
);
-- Reauthorization after a revoke must create a fresh scope timestamp; old receipts cannot resurrect.
CREATE TRIGGER operator_native_dashboard_scope_reactivation
BEFORE UPDATE ON operator_native_dashboard_scopes
WHEN OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL AND NEW.granted_at <= OLD.revoked_at
BEGIN SELECT RAISE(ABORT, 'Native dashboard scope requires a fresh grant'); END;
-- Full operator deactivation also retires this scope. Re-enabling the subject alone is insufficient.
CREATE TRIGGER operator_native_dashboard_subject_deactivated
AFTER UPDATE OF active, revoked_at ON operator_subjects
WHEN NEW.active=0 OR NEW.revoked_at IS NOT NULL
BEGIN
  UPDATE operator_native_dashboard_scopes
  SET revoked_at=COALESCE(revoked_at,NEW.revoked_at,unixepoch()*1000)
  WHERE subject=NEW.subject;
END;
