CREATE TABLE invitations (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, public_id TEXT NOT NULL UNIQUE,
 template_id TEXT NOT NULL, draft TEXT NOT NULL CHECK(json_valid(draft)),
 draft_version INTEGER NOT NULL DEFAULT 1 CHECK(draft_version > 0),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX invitations_owner ON invitations(owner_id, updated_at DESC);
CREATE TABLE revisions (
 id TEXT PRIMARY KEY, invitation_id TEXT NOT NULL REFERENCES invitations(id),
 draft_version INTEGER NOT NULL, snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
 created_at INTEGER NOT NULL, UNIQUE(invitation_id,draft_version)
);
CREATE TABLE media (
 id TEXT PRIMARY KEY, invitation_id TEXT NOT NULL REFERENCES invitations(id),
 storage_key TEXT UNIQUE NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL,
 width INTEGER NOT NULL, height INTEGER NOT NULL, sha256 TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX media_invitation ON media(invitation_id);
CREATE TABLE preview_grants (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, invitation_id TEXT NOT NULL REFERENCES invitations(id),
 revision_id TEXT NOT NULL REFERENCES revisions(id), request_key TEXT NOT NULL,
 fingerprint TEXT NOT NULL, slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 3),
 recipients TEXT NOT NULL CHECK(json_valid(recipients) AND json_type(recipients)='array' AND json_array_length(recipients)<=3),
 issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL CHECK(expires_at=issued_at+3600000),
 revoked_at INTEGER, html_key TEXT NOT NULL UNIQUE, UNIQUE(owner_id,slot), UNIQUE(owner_id,request_key)
);
CREATE INDEX preview_invitation ON preview_grants(invitation_id,owner_id);
CREATE TABLE reconciliation_cooldowns (
 order_id TEXT PRIMARY KEY, available_at INTEGER NOT NULL
);
