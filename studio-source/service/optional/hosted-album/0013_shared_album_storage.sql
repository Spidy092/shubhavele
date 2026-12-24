-- Requires 0009_album_delivery, 0011 proof allowance and 0012 production guard.
-- Apply before evaluation 0015 membership-view rename; no rows/entitlements are provisioned.
-- Preexisting album offers require separately verified storage accounting; no silent backfill.
CREATE TABLE photo_album_migration_empty_guard(empty INTEGER NOT NULL CHECK(empty=1));
INSERT INTO photo_album_migration_empty_guard SELECT NOT EXISTS(SELECT 1 FROM photo_album_offers);
DROP TABLE photo_album_migration_empty_guard;
CREATE TABLE photo_album_reservations (
 storage_key TEXT PRIMARY KEY, studio_id TEXT NOT NULL REFERENCES photo_proof_allowances(studio_id),
 gallery_id TEXT NOT NULL, version INTEGER NOT NULL, actor TEXT NOT NULL,
 offer_version TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK(typeof(byte_size)='integer' AND byte_size>0),
 digest TEXT NOT NULL CHECK(length(digest)=64 AND digest NOT GLOB '*[^0-9a-f]*'),
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 FOREIGN KEY(studio_id,gallery_id,version) REFERENCES photo_couple_final(studio_id,gallery_id,version)
);
CREATE INDEX photo_album_reservation_studio ON photo_album_reservations(studio_id);
CREATE TABLE photo_album_usage (
 storage_key TEXT PRIMARY KEY, studio_id TEXT NOT NULL REFERENCES photo_studios(id),
 gallery_id TEXT NOT NULL, offer_id TEXT NOT NULL UNIQUE REFERENCES photo_album_offers(id),
 byte_size INTEGER NOT NULL CHECK(typeof(byte_size)='integer' AND byte_size>0),
 offer_version TEXT NOT NULL
);
CREATE INDEX photo_album_usage_studio ON photo_album_usage(studio_id);
CREATE VIEW photo_studio_shared_storage AS SELECT a.studio_id,a.offer_version,a.max_bytes,a.expires_at,
  (SELECT COALESCE(SUM(byte_size),0) FROM photo_proofs WHERE studio_id=a.studio_id) +
  (SELECT COALESCE(SUM(byte_size),0) FROM photo_proof_reservations WHERE studio_id=a.studio_id) +
  (SELECT COALESCE(SUM(byte_size),0) FROM photo_album_usage WHERE studio_id=a.studio_id) +
  (SELECT COALESCE(SUM(byte_size),0) FROM photo_album_reservations WHERE studio_id=a.studio_id) AS bytes_used
 FROM photo_proof_allowances a;
CREATE TRIGGER photo_shared_album_reserve BEFORE INSERT ON photo_album_reservations
WHEN NOT EXISTS(SELECT 1 FROM photo_studio_shared_storage a
 WHERE a.studio_id=NEW.studio_id AND a.offer_version=NEW.offer_version
 AND a.expires_at>unixepoch() AND a.max_bytes>=a.bytes_used+NEW.byte_size)
BEGIN SELECT RAISE(ABORT,'Shared proof storage allowance exhausted'); END;
CREATE TRIGGER photo_shared_gallery_reserve BEFORE INSERT ON photo_proof_reservations
WHEN NOT EXISTS(SELECT 1 FROM photo_studio_shared_storage a
 WHERE a.studio_id=NEW.studio_id AND a.offer_version=NEW.offer_version
 AND a.expires_at>unixepoch() AND a.max_bytes>=a.bytes_used+NEW.byte_size)
BEGIN SELECT RAISE(ABORT,'Shared proof storage allowance exhausted'); END;
CREATE TRIGGER photo_shared_gallery_commit BEFORE INSERT ON photo_proofs
WHEN NOT EXISTS(SELECT 1 FROM photo_studio_shared_storage a
 WHERE a.studio_id=NEW.studio_id AND a.expires_at>unixepoch() AND a.max_bytes>=a.bytes_used)
BEGIN SELECT RAISE(ABORT,'Shared proof storage allowance exhausted'); END;
CREATE TRIGGER photo_shared_album_commit BEFORE INSERT ON photo_album_offers
WHEN NOT EXISTS(SELECT 1 FROM photo_album_reservations r JOIN photo_studio_shared_storage a USING(studio_id)
 WHERE r.storage_key=NEW.storage_key AND r.studio_id=NEW.studio_id AND r.gallery_id=NEW.gallery_id
 AND r.version=NEW.version AND r.actor=NEW.owner AND r.digest=NEW.digest AND r.offer_version=a.offer_version
 AND a.expires_at>unixepoch() AND a.max_bytes>=a.bytes_used)
BEGIN SELECT RAISE(ABORT,'Shared album storage reservation unavailable'); END;
CREATE TRIGGER photo_shared_album_settle AFTER INSERT ON photo_album_offers
BEGIN
 INSERT INTO photo_album_usage(storage_key,studio_id,gallery_id,offer_id,byte_size,offer_version)
 SELECT r.storage_key,r.studio_id,r.gallery_id,NEW.id,r.byte_size,r.offer_version FROM photo_album_reservations r WHERE r.storage_key=NEW.storage_key;
 DELETE FROM photo_album_reservations WHERE storage_key=NEW.storage_key;
END;
CREATE TRIGGER photo_album_usage_immutable BEFORE UPDATE ON photo_album_usage
BEGIN SELECT RAISE(ABORT,'Frozen album accounting'); END;
CREATE TRIGGER photo_album_usage_keep BEFORE DELETE ON photo_album_usage
BEGIN SELECT RAISE(ABORT,'Frozen album accounting'); END;
