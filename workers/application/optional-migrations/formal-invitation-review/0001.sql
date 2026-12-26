-- Local review receipt only, for the separately proposed Naadu schema2/template8/renderer8.
-- No route, reviewer grant, payment, publication or release is created by this table.
-- @statement
CREATE TABLE formal_invitation_reviews (
 receipt_id TEXT PRIMARY KEY NOT NULL CHECK(length(receipt_id)=36),
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 128),
 draft_version INTEGER NOT NULL CHECK(typeof(draft_version)='integer' AND draft_version BETWEEN 1 AND 9007199254740991),
 schema_version INTEGER NOT NULL CHECK(schema_version=2),
 template_version INTEGER NOT NULL CHECK(template_version=8),
 renderer_version INTEGER NOT NULL CHECK(renderer_version=8),
 draft_sha256 TEXT NOT NULL CHECK(length(draft_sha256)=64 AND draft_sha256 NOT GLOB '*[^0-9a-f]*'),
 snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
 markers_json TEXT NOT NULL CHECK(json_valid(markers_json) AND json_type(markers_json)='array'
   AND json_array_length(markers_json) BETWEEN 1 AND 32 AND length(markers_json)<=8192),
 reviewed_at INTEGER NOT NULL CHECK(typeof(reviewed_at)='integer' AND reviewed_at BETWEEN 1 AND 253402300799999),
 UNIQUE(invitation_id,draft_version)
);
-- Immutable event contents; retention/deletion remains separately governed.
-- @statement
CREATE TRIGGER formal_invitation_review_immutable
 BEFORE UPDATE ON formal_invitation_reviews
 BEGIN SELECT RAISE(ABORT,'Formal invitation review receipt is immutable'); END;
-- @statement
CREATE TRIGGER formal_invitation_review_no_replace
 BEFORE INSERT ON formal_invitation_reviews
 WHEN EXISTS(SELECT 1 FROM formal_invitation_reviews q WHERE q.receipt_id=NEW.receipt_id
  OR (q.invitation_id=NEW.invitation_id AND q.draft_version=NEW.draft_version))
 BEGIN SELECT RAISE(IGNORE); END;
