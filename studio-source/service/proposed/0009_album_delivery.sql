-- Private Studio rehearsal after 0006. Approval never changes the album bytes.
CREATE TABLE photo_album_offers (
 id TEXT PRIMARY KEY, studio_id TEXT NOT NULL, gallery_id TEXT NOT NULL, version INTEGER NOT NULL,
 edition INTEGER NOT NULL CHECK(edition>0), owner TEXT NOT NULL, recipient TEXT NOT NULL CHECK(owner<>recipient),
 storage_key TEXT UNIQUE NOT NULL, digest TEXT NOT NULL, until INTEGER NOT NULL, created INTEGER NOT NULL DEFAULT(unixepoch()),
 closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1)),
 UNIQUE(studio_id,gallery_id,edition),
 FOREIGN KEY(studio_id,gallery_id,version) REFERENCES photo_couple_final(studio_id,gallery_id,version),
 FOREIGN KEY(studio_id,owner) REFERENCES photo_studio_memberships(studio_id,subject)
);
CREATE INDEX photo_album_recipient ON photo_album_offers(recipient,until);
CREATE TABLE photo_album_answers (
 id TEXT PRIMARY KEY REFERENCES photo_album_offers(id),
 decision TEXT NOT NULL CHECK(decision IN('approved','changes')),
 feedback TEXT NOT NULL, recorded INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE photo_album_deliveries (
 id TEXT PRIMARY KEY REFERENCES photo_album_answers(id),
 recorded INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TRIGGER photo_album_stop AFTER UPDATE OF active ON photo_studio_memberships WHEN NEW.active=0
BEGIN UPDATE photo_album_offers SET closed=1 WHERE studio_id=NEW.studio_id AND owner=NEW.subject AND closed=0; END;
CREATE TRIGGER photo_album_fixed BEFORE UPDATE OF id,studio_id,gallery_id,version,edition,owner,recipient,storage_key,digest,until,created ON photo_album_offers
BEGIN SELECT RAISE(ABORT,'Frozen proof'); END;
CREATE TRIGGER photo_album_no_reopen BEFORE UPDATE OF closed ON photo_album_offers WHEN OLD.closed=1 AND NEW.closed=0
BEGIN SELECT RAISE(ABORT,'Access ended'); END;
CREATE TRIGGER photo_album_decided BEFORE UPDATE ON photo_album_answers
BEGIN SELECT RAISE(ABORT,'Frozen decision'); END;
CREATE VIEW photo_album_history AS SELECT o.*,a.decision,a.feedback,a.recorded AS decided,d.recorded AS delivered
 FROM photo_album_offers o LEFT JOIN photo_album_answers a USING(id)
 LEFT JOIN photo_album_deliveries d USING(id)
 JOIN photo_studios s ON s.id=o.studio_id AND s.owner_subject=o.owner
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=o.owner AND m.active=1;
CREATE VIEW photo_album_current AS SELECT o.* FROM photo_album_history o
 WHERE closed=0 AND until>unixepoch()
 AND edition=(SELECT max(edition) FROM photo_album_offers WHERE gallery_id=o.gallery_id AND studio_id=o.studio_id)
 AND version=(SELECT max(version) FROM photo_gallery_revisions WHERE gallery_id=o.gallery_id AND studio_id=o.studio_id);
CREATE TRIGGER photo_album_answers_keep BEFORE DELETE ON photo_album_answers
BEGIN SELECT RAISE(ABORT,'Frozen decision'); END;
CREATE TRIGGER photo_album_delivery_keep BEFORE DELETE ON photo_album_deliveries
BEGIN SELECT RAISE(ABORT,'Frozen delivery'); END;
CREATE TRIGGER photo_album_delivery_fixed BEFORE UPDATE ON photo_album_deliveries
BEGIN SELECT RAISE(ABORT,'Frozen delivery'); END;
