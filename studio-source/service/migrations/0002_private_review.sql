-- Applies ONLY to the dedicated photographer product, after 0001.
CREATE TABLE photo_team_operators (subject TEXT PRIMARY KEY, active INTEGER NOT NULL CHECK(active IN(0,1)));
-- Fulfilment staff or a trusted payment reconciliation service records a verified offline purchase.
-- Nothing in the public Worker can create/modify these operator or entitlement rows.
CREATE TABLE photo_verified_purchases (purchase_reference TEXT PRIMARY KEY, owner_subject TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN(0,1)));
CREATE TABLE photo_review_grants (
 id TEXT PRIMARY KEY, token_digest TEXT UNIQUE NOT NULL, studio_id TEXT NOT NULL, gallery_id TEXT NOT NULL, version INTEGER NOT NULL,
 role TEXT NOT NULL CHECK(role IN('family','couple')), created_by TEXT NOT NULL, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN(0,1)),
 edition INTEGER NOT NULL DEFAULT 0, picks_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(picks_json)),
 FOREIGN KEY(studio_id, gallery_id, version) REFERENCES photo_gallery_revisions(studio_id,gallery_id,version),
 FOREIGN KEY(studio_id, created_by) REFERENCES photo_studio_memberships(studio_id,subject), UNIQUE(studio_id,gallery_id,version,id)
);
CREATE INDEX photo_review_scope ON photo_review_grants(studio_id,gallery_id,version,role);
CREATE TABLE photo_couple_final (
 studio_id TEXT NOT NULL, gallery_id TEXT NOT NULL, version INTEGER NOT NULL, grant_id TEXT NOT NULL, picks_json TEXT NOT NULL CHECK(json_valid(picks_json)), approved_at TEXT NOT NULL,
 FOREIGN KEY(studio_id,gallery_id,version,grant_id) REFERENCES photo_review_grants(studio_id,gallery_id,version,id),
 PRIMARY KEY(studio_id,gallery_id,version)
);
CREATE TRIGGER photo_couple_final_no_change BEFORE UPDATE ON photo_couple_final BEGIN SELECT RAISE(ABORT,'Approval is immutable'); END;
CREATE TABLE photo_proofs (
 studio_id TEXT NOT NULL, gallery_id TEXT NOT NULL, asset_id TEXT NOT NULL, storage_key TEXT NOT NULL UNIQUE, byte_size INTEGER NOT NULL CHECK(byte_size>0),
 FOREIGN KEY(studio_id,gallery_id) REFERENCES photo_galleries(studio_id,id), PRIMARY KEY(studio_id,gallery_id,asset_id)
);
