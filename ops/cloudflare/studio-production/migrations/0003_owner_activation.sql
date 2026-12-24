-- Dedicated Photo Studio only. Existing provisioned studios have no activation row.
CREATE TABLE photo_owner_activations (
  studio_id TEXT PRIMARY KEY REFERENCES photo_studios(id),
  generation INTEGER NOT NULL DEFAULT 0 CHECK(generation>=0),
  token_digest TEXT UNIQUE,
  issued_by TEXT,
  issued_at INTEGER,
  expires_at INTEGER,
  used_at INTEGER,
  revoked_at INTEGER,
  revoked_by TEXT,
  CHECK ((revoked_at IS NULL)=(revoked_by IS NULL)),
  CHECK ((generation=0 AND issued_by IS NULL AND issued_at IS NULL AND expires_at IS NULL)
         OR (generation>0 AND issued_by IS NOT NULL AND issued_at IS NOT NULL AND expires_at=issued_at+86400)),
  CHECK (used_at IS NULL OR issued_at IS NOT NULL)
);
-- The owner grant is part of exactly the same D1 write as consuming the link.
CREATE TRIGGER photo_owner_activation_grant AFTER UPDATE OF used_at ON photo_owner_activations
WHEN OLD.used_at IS NULL AND NEW.used_at IS NOT NULL
BEGIN INSERT INTO photo_studio_memberships(studio_id,subject,active,updated_by,updated_at) SELECT id,owner_subject,1,NEW.issued_by,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM photo_studios WHERE id=NEW.studio_id; END;

-- Mark only studios created after this migration. Old Worker batches that would immediately
-- grant membership are rolled back rather than leaving a second route around activation.
CREATE TRIGGER photo_new_studio_needs_activation AFTER INSERT ON photo_studios
BEGIN INSERT INTO photo_owner_activations(studio_id) VALUES(NEW.id); END;
CREATE TRIGGER photo_pending_studio_no_member BEFORE INSERT ON photo_studio_memberships
WHEN NEW.active=1 AND EXISTS(SELECT 1 FROM photo_owner_activations WHERE studio_id=NEW.studio_id AND used_at IS NULL)
BEGIN SELECT RAISE(ABORT,'Studio owner activation is required'); END;

-- Non-secret history of each issuance, replacement, owner confirmation and team cancellation.
CREATE TABLE photo_owner_activation_events (
 studio_id TEXT NOT NULL REFERENCES photo_studios(id), generation INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('issued','consumed','revoked')), actor TEXT NOT NULL, at INTEGER NOT NULL,
 PRIMARY KEY(studio_id,generation,kind)
);
CREATE TRIGGER photo_owner_issue_event AFTER UPDATE OF generation ON photo_owner_activations WHEN NEW.generation>OLD.generation
BEGIN INSERT INTO photo_owner_activation_events VALUES(NEW.studio_id,NEW.generation,'issued',NEW.issued_by,NEW.issued_at); END;
CREATE TRIGGER photo_owner_consume_event AFTER UPDATE OF used_at ON photo_owner_activations WHEN OLD.used_at IS NULL AND NEW.used_at IS NOT NULL
BEGIN INSERT INTO photo_owner_activation_events SELECT NEW.studio_id,NEW.generation,'consumed',owner_subject,NEW.used_at FROM photo_studios WHERE id=NEW.studio_id; END;
CREATE TRIGGER photo_owner_revoke_event AFTER UPDATE OF revoked_at ON photo_owner_activations WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
BEGIN INSERT INTO photo_owner_activation_events VALUES(NEW.studio_id,NEW.generation,'revoked',NEW.revoked_by,NEW.revoked_at); END;
CREATE TRIGGER photo_owner_events_no_update BEFORE UPDATE ON photo_owner_activation_events
BEGIN SELECT RAISE(ABORT,'Activation history is immutable'); END;
CREATE TRIGGER photo_owner_events_no_delete BEFORE DELETE ON photo_owner_activation_events
BEGIN SELECT RAISE(ABORT,'Activation history is immutable'); END;
