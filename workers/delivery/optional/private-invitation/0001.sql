-- Optional dedicated invitation-access D1 only. No seed or production migration.
CREATE TABLE controlled_invitation_access (
 public_id TEXT PRIMARY KEY NOT NULL CHECK(length(public_id) BETWEEN 16 AND 96 AND public_id NOT GLOB '*[^A-Za-z0-9_-]*'),
 access_revision INTEGER NOT NULL CHECK(typeof(access_revision)='integer' AND access_revision BETWEEN 1 AND 9007199254740991),
 publication_generation INTEGER NOT NULL CHECK(typeof(publication_generation)='integer' AND publication_generation BETWEEN 1 AND 9007199254740991),
 mode TEXT NOT NULL CHECK(mode IN('link','password','unpublished')),
 expires_ms INTEGER CHECK(expires_ms IS NULL OR (typeof(expires_ms)='integer' AND expires_ms BETWEEN 1 AND 9007199254740991)),
 password_salt TEXT CHECK(password_salt IS NULL OR (length(password_salt)=32 AND password_salt NOT GLOB '*[^0-9a-f]*')),
 password_hash TEXT CHECK(password_hash IS NULL OR(length(password_hash)=64 AND password_hash NOT GLOB '*[^0-9a-f]*')),
 session_ttl_ms INTEGER CHECK(session_ttl_ms IS NULL OR (typeof(session_ttl_ms)='integer' AND session_ttl_ms BETWEEN 1 AND 86400000)),
 updated_by TEXT NOT NULL CHECK(length(updated_by) BETWEEN 1 AND 128),
 CHECK((mode='password' AND password_salt IS NOT NULL AND password_hash IS NOT NULL AND session_ttl_ms IS NOT NULL)
 OR(mode<>'password' AND password_salt IS NULL AND password_hash IS NULL AND session_ttl_ms IS NULL))
);
CREATE TABLE controlled_invitation_access_events (
 public_id TEXT NOT NULL REFERENCES controlled_invitation_access(public_id), access_revision INTEGER NOT NULL, publication_generation INTEGER NOT NULL,
 mode TEXT NOT NULL, actor_ref TEXT NOT NULL, at_ms INTEGER NOT NULL,
 PRIMARY KEY(public_id,access_revision)
);
CREATE TRIGGER controlled_invitation_access_first BEFORE INSERT ON controlled_invitation_access WHEN NEW.access_revision<>1
BEGIN SELECT RAISE(ABORT,'Access revision must begin at one'); END;
CREATE TRIGGER controlled_invitation_access_next BEFORE UPDATE ON controlled_invitation_access
WHEN NEW.public_id<>OLD.public_id OR NEW.access_revision<>OLD.access_revision+1 OR NEW.publication_generation<OLD.publication_generation
 OR(OLD.mode='unpublished' AND NEW.mode<>'unpublished' AND NEW.publication_generation<=OLD.publication_generation)
BEGIN SELECT RAISE(ABORT,'Stale access or publication revision'); END;
CREATE TRIGGER controlled_invitation_access_keep BEFORE DELETE ON controlled_invitation_access
BEGIN SELECT RAISE(ABORT,'Preserve invitation access tombstones'); END;
CREATE TRIGGER controlled_invitation_access_audit_insert AFTER INSERT ON controlled_invitation_access
BEGIN INSERT INTO controlled_invitation_access_events VALUES(NEW.public_id,NEW.access_revision,NEW.publication_generation,NEW.mode,NEW.updated_by,CAST(unixepoch('subsec')*1000 AS INTEGER)); END;
CREATE TRIGGER controlled_invitation_access_audit_update AFTER UPDATE ON controlled_invitation_access
BEGIN INSERT INTO controlled_invitation_access_events VALUES(NEW.public_id,NEW.access_revision,NEW.publication_generation,NEW.mode,NEW.updated_by,CAST(unixepoch('subsec')*1000 AS INTEGER)); END;
CREATE TRIGGER controlled_invitation_access_event_keep BEFORE DELETE ON controlled_invitation_access_events
BEGIN SELECT RAISE(ABORT,'Invitation access audit is immutable'); END;
CREATE TRIGGER controlled_invitation_access_event_fixed BEFORE UPDATE ON controlled_invitation_access_events
BEGIN SELECT RAISE(ABORT,'Invitation access audit is immutable'); END;
CREATE TABLE controlled_invitation_sessions (
 token_digest TEXT PRIMARY KEY NOT NULL CHECK(length(token_digest)=64 AND token_digest NOT GLOB '*[^0-9a-f]*'),
 public_id TEXT NOT NULL REFERENCES controlled_invitation_access(public_id), access_revision INTEGER NOT NULL, publication_generation INTEGER NOT NULL,
 issued_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL CHECK(expires_ms>issued_ms), revoked_ms INTEGER CHECK(revoked_ms IS NULL OR revoked_ms>=issued_ms)
);
CREATE INDEX controlled_invitation_session_site ON controlled_invitation_sessions(public_id,access_revision,publication_generation,expires_ms);
CREATE TRIGGER controlled_invitation_session_fixed BEFORE UPDATE ON controlled_invitation_sessions
WHEN OLD.revoked_ms IS NOT NULL OR NEW.revoked_ms IS NULL OR NEW.token_digest<>OLD.token_digest OR NEW.public_id<>OLD.public_id OR NEW.access_revision<>OLD.access_revision OR NEW.publication_generation<>OLD.publication_generation OR NEW.issued_ms<>OLD.issued_ms OR NEW.expires_ms<>OLD.expires_ms
BEGIN SELECT RAISE(ABORT,'Invitation session cannot be reactivated or rewritten'); END;
CREATE TABLE controlled_invitation_login_attempts (
 public_id TEXT NOT NULL REFERENCES controlled_invitation_access(public_id),
 bucket INTEGER NOT NULL,
 principal_digest TEXT NOT NULL CHECK(length(principal_digest)=64 AND principal_digest NOT GLOB '*[^0-9a-f]*'),
 attempts INTEGER NOT NULL CHECK(attempts>=1),
 PRIMARY KEY(public_id,bucket,principal_digest)
);
