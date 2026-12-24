-- Additive migration for self-contained RFC 6238 TOTP MFA on operator-access D1.
-- NEVER apply to application or Studio D1. No default operators or secrets are seeded.
PRAGMA foreign_keys = ON;

CREATE TABLE operator_subject_scopes (
  subject TEXT NOT NULL REFERENCES operator_subjects(subject),
  action TEXT NOT NULL CHECK (action IN ('dashboard.read', 'customer.read', 'audit.read', 'studio.manage', 'operator.revoke')),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (subject, action)
);

-- Encrypted TOTP secret (AES-256-GCM using Worker secret OPERATOR_TOTP_KEY).
-- Format: v1:<iv_b64>:<ciphertext_and_tag_b64>
CREATE TABLE operator_mfa_state (
  subject TEXT PRIMARY KEY REFERENCES operator_subjects(subject),
  totp_secret_enc TEXT NOT NULL,
  last_totp_step INTEGER,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until INTEGER,
  updated_at INTEGER NOT NULL
);
