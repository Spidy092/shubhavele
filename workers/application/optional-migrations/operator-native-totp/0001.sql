-- Additive app D1 migration for Better Auth 1.7.30. No operator or permission is seeded.
ALTER TABLE user ADD COLUMN twoFactorEnabled INTEGER NOT NULL DEFAULT 0 CHECK(twoFactorEnabled IN(0,1));
CREATE TABLE twoFactor (
  id TEXT PRIMARY KEY NOT NULL, secret TEXT NOT NULL, backupCodes TEXT NOT NULL,
  userId TEXT NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE,
  verified INTEGER NOT NULL DEFAULT 1 CHECK(verified IN(0,1)),
  failedVerificationCount INTEGER NOT NULL DEFAULT 0, lockedUntil DATE
);
CREATE INDEX twoFactor_secret ON twoFactor(secret);
CREATE TABLE operator_native_subject (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  active INTEGER NOT NULL DEFAULT 0 CHECK(active IN(0,1)), epoch INTEGER NOT NULL DEFAULT 1 CHECK(epoch>0),
  enrollment_digest TEXT CHECK(enrollment_digest IS NULL OR length(enrollment_digest)=64),
  enrollment_expires_ms INTEGER
);
CREATE TABLE operator_native_challenge (
  digest TEXT PRIMARY KEY NOT NULL CHECK(length(digest)=64), user_id TEXT NOT NULL REFERENCES operator_native_subject(user_id) ON DELETE CASCADE,
  epoch INTEGER NOT NULL, expires_ms INTEGER NOT NULL
);
CREATE INDEX operator_native_challenge_expiry ON operator_native_challenge(expires_ms);
CREATE TABLE operator_native_code_use (
  tag TEXT PRIMARY KEY NOT NULL CHECK(length(tag)=64), challenge TEXT NOT NULL, expires_ms INTEGER NOT NULL
);
CREATE INDEX operator_native_code_expiry ON operator_native_code_use(expires_ms);
CREATE TABLE operator_native_proof (
  session_id TEXT PRIMARY KEY NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES operator_native_subject(user_id) ON DELETE CASCADE,
  epoch INTEGER NOT NULL, challenge_digest TEXT NOT NULL UNIQUE,
  issued_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL CHECK(expires_ms>issued_ms)
);
CREATE INDEX operator_native_proof_expiry ON operator_native_proof(expires_ms);
-- Re-activation can never resurrect old proofs or challenges.
CREATE TRIGGER operator_native_active_changed AFTER UPDATE OF active ON operator_native_subject
WHEN OLD.active<>NEW.active BEGIN UPDATE operator_native_subject SET epoch=epoch+1,enrollment_digest=NULL,enrollment_expires_ms=NULL WHERE user_id=NEW.user_id; END;
CREATE TRIGGER operator_native_factor_removed AFTER DELETE ON twoFactor
BEGIN UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=OLD.userId; END;
CREATE TRIGGER operator_native_factor_changed AFTER UPDATE OF secret,verified ON twoFactor
WHEN OLD.secret<>NEW.secret OR OLD.verified<>NEW.verified BEGIN UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=NEW.userId; END;
CREATE TRIGGER operator_native_password_changed AFTER UPDATE OF password ON account
WHEN OLD.password IS NOT NEW.password BEGIN UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=NEW.userId; END;
CREATE TRIGGER operator_native_identity_changed AFTER UPDATE OF email,emailVerified,twoFactorEnabled ON user
WHEN OLD.email IS NOT NEW.email OR OLD.emailVerified IS NOT NEW.emailVerified OR OLD.twoFactorEnabled IS NOT NEW.twoFactorEnabled
BEGIN UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=NEW.id; END;
