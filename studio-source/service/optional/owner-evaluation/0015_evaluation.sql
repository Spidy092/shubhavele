-- Dedicated real Studio evaluation D1 only, after ordinary Studio migrations
-- including 0011_proof_allowance. No production/paid DB, no automatic grants.
-- Legacy mandatory purchase_reference is an internal namespace, never a purchase.
-- Abort accidental application on any DB that already has paid or operator data.
CREATE TABLE photo_evaluation_empty_guard (empty INTEGER NOT NULL CHECK(empty=1));
INSERT INTO photo_evaluation_empty_guard SELECT
 (NOT EXISTS(SELECT 1 FROM photo_studios) AND NOT EXISTS(SELECT 1 FROM photo_verified_purchases)
 AND NOT EXISTS(SELECT 1 FROM photo_team_operators));
DROP TABLE photo_evaluation_empty_guard;
CREATE TABLE photo_evaluation_grants (
  studio_id TEXT PRIMARY KEY REFERENCES photo_studios(id),
  owner_subject TEXT NOT NULL UNIQUE,
  granted_by TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at=issued_at+604800),
  max_bytes INTEGER NOT NULL CHECK(max_bytes=1000000000),
  max_photos INTEGER NOT NULL CHECK(max_photos=100),
  revoked_at INTEGER,
  CHECK(revoked_at IS NULL OR revoked_at>=issued_at)
);
-- Retain the original physical membership table for the normal schema's FKs.
-- A time-aware view supplies the same real authorization contract to every
-- Studio API, including the recipient proof/approval SQL.
ALTER TABLE photo_studio_memberships RENAME TO photo_evaluation_membership_records;
DROP TRIGGER photo_pending_studio_no_member;
CREATE VIEW photo_studio_memberships AS
SELECT m.studio_id,m.subject,m.active,m.updated_by,m.updated_at
FROM photo_evaluation_membership_records m JOIN photo_evaluation_grants g
ON m.studio_id=g.studio_id AND m.subject=g.owner_subject
WHERE m.active=1 AND g.revoked_at IS NULL AND g.issued_at<=unixepoch() AND g.expires_at>unixepoch();
-- No paid purchase or team ability can be fabricated in an evaluation database.
CREATE TRIGGER evaluation_no_purchase BEFORE INSERT ON photo_verified_purchases
BEGIN SELECT RAISE(ABORT,'Evaluation database cannot record purchases'); END;
CREATE TRIGGER evaluation_no_team BEFORE INSERT ON photo_team_operators
BEGIN SELECT RAISE(ABORT,'Evaluation database is owner-only'); END;
CREATE TRIGGER evaluation_studio_reference BEFORE INSERT ON photo_studios
WHEN NEW.purchase_reference<>'owner-evaluation:'||NEW.id OR EXISTS(SELECT 1 FROM photo_studios)
BEGIN SELECT RAISE(ABORT,'Non-purchase evaluation reference required'); END;
CREATE TRIGGER evaluation_grant_valid BEFORE INSERT ON photo_evaluation_grants
WHEN NOT EXISTS(SELECT 1 FROM photo_studios s WHERE s.id=NEW.studio_id AND s.owner_subject=NEW.owner_subject
 AND s.purchase_reference='owner-evaluation:'||s.id)
OR EXISTS(SELECT 1 FROM photo_evaluation_grants) OR NEW.issued_at>unixepoch() OR NEW.expires_at<=unixepoch() OR NEW.revoked_at IS NOT NULL
BEGIN SELECT RAISE(ABORT,'Invalid evaluation grant'); END;
CREATE TRIGGER evaluation_membership_valid BEFORE INSERT ON photo_evaluation_membership_records
WHEN NOT EXISTS(SELECT 1 FROM photo_evaluation_grants g WHERE g.studio_id=NEW.studio_id AND g.owner_subject=NEW.subject
 AND g.revoked_at IS NULL AND g.expires_at>unixepoch() AND NEW.active=1)
BEGIN SELECT RAISE(ABORT,'Only the active evaluation owner may be enrolled'); END;
CREATE TRIGGER evaluation_grant_enrol AFTER INSERT ON photo_evaluation_grants
BEGIN
 INSERT INTO photo_evaluation_membership_records(studio_id,subject,active,updated_by,updated_at)
 VALUES(NEW.studio_id,NEW.owner_subject,1,NEW.granted_by,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
 INSERT INTO photo_proof_allowances(studio_id,offer_version,max_bytes,expires_at)
 VALUES(NEW.studio_id,'owner-evaluation-v1',NEW.max_bytes,NEW.expires_at);
END;
CREATE TRIGGER evaluation_grant_no_rewrite BEFORE UPDATE ON photo_evaluation_grants
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR OLD.studio_id<>NEW.studio_id OR OLD.owner_subject<>NEW.owner_subject
 OR OLD.granted_by<>NEW.granted_by OR OLD.issued_at<>NEW.issued_at OR OLD.expires_at<>NEW.expires_at
 OR OLD.max_bytes<>NEW.max_bytes OR OLD.max_photos<>NEW.max_photos
BEGIN SELECT RAISE(ABORT,'Evaluation grant cannot be rewritten'); END;
CREATE TRIGGER evaluation_grant_no_delete BEFORE DELETE ON photo_evaluation_grants
BEGIN SELECT RAISE(ABORT,'Evaluation grant cannot be deleted'); END;
CREATE TRIGGER evaluation_grant_disable AFTER UPDATE OF revoked_at ON photo_evaluation_grants WHEN NEW.revoked_at IS NOT NULL
BEGIN UPDATE photo_evaluation_membership_records SET active=0,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE studio_id=NEW.studio_id;
END;
-- Reservations count both committed photos and in-flight writes; ignored
-- inserts use the existing real upload handler's quota-full response.
CREATE TRIGGER evaluation_photo_reserve BEFORE INSERT ON photo_proof_reservations
WHEN NOT EXISTS(SELECT 1 FROM photo_evaluation_grants g JOIN photo_studio_memberships m
 ON m.studio_id=g.studio_id AND m.subject=NEW.actor WHERE g.studio_id=NEW.studio_id
 AND g.max_photos>(SELECT count(*) FROM photo_proofs WHERE studio_id=g.studio_id)
 +(SELECT count(*) FROM photo_proof_reservations WHERE studio_id=g.studio_id))
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER evaluation_photo_settle BEFORE INSERT ON photo_proofs
WHEN NOT EXISTS(SELECT 1 FROM photo_evaluation_grants g JOIN photo_studio_memberships m ON m.studio_id=g.studio_id
 JOIN photo_proof_reservations r ON r.studio_id=g.studio_id AND r.storage_key=NEW.storage_key AND r.actor=m.subject
 WHERE g.studio_id=NEW.studio_id AND g.max_photos>=(SELECT count(*) FROM photo_proofs WHERE studio_id=g.studio_id)
 +(SELECT count(*) FROM photo_proof_reservations WHERE studio_id=g.studio_id))
BEGIN SELECT RAISE(IGNORE); END;
