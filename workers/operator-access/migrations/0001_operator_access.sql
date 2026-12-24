-- Dedicated operator-access D1 database. NEVER apply to application or Studio D1.
-- No default operators, passwords, or grants are seeded.
PRAGMA foreign_keys = ON;

CREATE TABLE operator_subjects (
  subject TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'studio_operator', 'auditor')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  mfa_enrolled_at INTEGER,
  enrolled_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE TABLE operator_grants (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL REFERENCES operator_subjects(subject),
  action TEXT NOT NULL CHECK (action IN ('dashboard.read', 'customer.read', 'audit.read', 'studio.manage', 'operator.revoke')),
  session_digest TEXT NOT NULL CHECK (length(session_digest) = 64),
  mfa_verified INTEGER NOT NULL CHECK (mfa_verified IN (0, 1)),
  issued_by TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > issued_at),
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1)),
  UNIQUE (subject, action, session_digest)
);
CREATE INDEX operator_grants_lookup ON operator_grants(subject, action, session_digest, revoked, expires_at);

-- Immutable append-only audit history. Never store raw cookies, tokens, emails, or passwords.
CREATE TABLE operator_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL CHECK (event_type IN ('authorize_allow', 'authorize_deny', 'grant_revoked', 'subject_revoked')),
  actor_subject TEXT,
  target_subject TEXT,
  action TEXT,
  reason TEXT NOT NULL,
  recorded_at INTEGER NOT NULL
);
CREATE INDEX operator_audit_time ON operator_audit_log(recorded_at DESC, id DESC);

CREATE TRIGGER operator_audit_no_update BEFORE UPDATE ON operator_audit_log
BEGIN SELECT RAISE(ABORT, 'Operator audit log is immutable'); END;

CREATE TRIGGER operator_audit_no_delete BEFORE DELETE ON operator_audit_log
BEGIN SELECT RAISE(ABORT, 'Operator audit log is immutable'); END;
