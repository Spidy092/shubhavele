-- Optional source-only schema. Must not be applied to a live database before approval.
CREATE TABLE printable_private_versions (
 draft_id TEXT NOT NULL,
 owner_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
 local_draft_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=1),
 frozen_json TEXT NOT NULL CHECK(json_valid(frozen_json) AND length(frozen_json)<=8192),
 source_ref TEXT NOT NULL,
 created_ms INTEGER NOT NULL,
 PRIMARY KEY(draft_id,version),
 UNIQUE(owner_id,local_draft_id,version)
);
CREATE INDEX printable_owner_versions ON printable_private_versions(owner_id,created_ms DESC);
-- Immutable version contents and ownership; account deletion remains outside this optional module.
CREATE TRIGGER printable_version_no_update BEFORE UPDATE ON printable_private_versions BEGIN
 SELECT RAISE(ABORT,'immutable_printable_version');
END;
