-- Disposable local proof allowance. A trusted entitlement publisher would own these rows.
CREATE TABLE photo_proof_allowances (
 studio_id TEXT PRIMARY KEY REFERENCES photo_studios(id),
 offer_version TEXT NOT NULL,
 max_bytes INTEGER NOT NULL CHECK(typeof(max_bytes)='integer' AND max_bytes>=0),
 expires_at INTEGER NOT NULL
);
CREATE TABLE photo_proof_reservations (
 storage_key TEXT PRIMARY KEY, studio_id TEXT NOT NULL REFERENCES photo_proof_allowances(studio_id),
 gallery_id TEXT NOT NULL, asset_id TEXT NOT NULL, actor TEXT NOT NULL,
 offer_version TEXT NOT NULL, byte_size INTEGER NOT NULL CHECK(byte_size>0),
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 UNIQUE(studio_id,gallery_id,asset_id),
 FOREIGN KEY(studio_id,gallery_id) REFERENCES photo_galleries(studio_id,id)
);
CREATE INDEX photo_proof_reservations_studio ON photo_proof_reservations(studio_id);
CREATE TRIGGER photo_proof_charge BEFORE INSERT ON photo_proofs
WHEN EXISTS(SELECT 1 FROM photo_proof_allowances WHERE studio_id=NEW.studio_id)
AND NOT EXISTS(SELECT 1 FROM photo_proof_reservations r JOIN photo_proof_allowances a USING(studio_id)
 WHERE r.storage_key=NEW.storage_key AND r.studio_id=NEW.studio_id AND r.gallery_id=NEW.gallery_id
 AND r.asset_id=NEW.asset_id AND r.byte_size=NEW.byte_size AND a.offer_version=r.offer_version AND a.expires_at>unixepoch()
 AND a.max_bytes >= (SELECT coalesce(sum(byte_size),0) FROM photo_proofs WHERE studio_id=NEW.studio_id)
                 + (SELECT coalesce(sum(byte_size),0) FROM photo_proof_reservations WHERE studio_id=NEW.studio_id))
BEGIN SELECT RAISE(ABORT,'Proof charge unavailable'); END;
CREATE TRIGGER photo_proof_settle AFTER INSERT ON photo_proofs
BEGIN DELETE FROM photo_proof_reservations WHERE storage_key=NEW.storage_key; END;
