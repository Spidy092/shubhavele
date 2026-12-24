-- Disposable Studio pilot only, after proposed 0006.
CREATE TABLE photo_events (
 code TEXT PRIMARY KEY, studio_id TEXT NOT NULL, gallery_id TEXT NOT NULL,
 version INTEGER NOT NULL, owner TEXT NOT NULL, until INTEGER NOT NULL,
 closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN(0,1)),
 FOREIGN KEY(studio_id,gallery_id,version) REFERENCES photo_gallery_revisions(studio_id,gallery_id,version),
 FOREIGN KEY(studio_id,owner) REFERENCES photo_studio_memberships(studio_id,subject)
);
CREATE TABLE photo_guest_requests (
 code TEXT NOT NULL REFERENCES photo_events(code), guest TEXT NOT NULL,
 ticket TEXT NOT NULL UNIQUE, withdrawn INTEGER NOT NULL DEFAULT 0 CHECK(withdrawn IN(0,1)),
 PRIMARY KEY(code,guest)
);
CREATE TABLE photo_guest_releases (
 ticket TEXT NOT NULL REFERENCES photo_guest_requests(ticket), asset TEXT NOT NULL,
 download INTEGER NOT NULL CHECK(download IN(0,1)), suppressed INTEGER DEFAULT 0 NOT NULL CHECK(suppressed IN(0,1)),
 PRIMARY KEY(ticket,asset)
);
CREATE TRIGGER photo_stop_events AFTER UPDATE OF active ON photo_studio_memberships WHEN NEW.active=0
BEGIN UPDATE photo_events SET closed=1 WHERE studio_id=NEW.studio_id AND owner=NEW.subject; END;
CREATE VIEW photo_open_events AS SELECT e.* FROM photo_events e
 JOIN photo_studios s ON s.id=e.studio_id AND s.owner_subject=e.owner
 JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=e.owner
 WHERE m.active=1 AND e.closed=0 AND e.until>unixepoch();
CREATE VIEW photo_event_proofs AS SELECT e.code,e.owner,p.asset_id AS asset,p.storage_key
 FROM photo_open_events e JOIN photo_gallery_revisions r USING(studio_id,gallery_id,version)
 JOIN json_each(r.items_json) j JOIN photo_proofs p ON p.gallery_id=e.gallery_id
 AND p.studio_id=e.studio_id AND p.asset_id=json_extract(j.value,'$.assetId');
CREATE VIEW photo_guest_visible AS SELECT p.code,q.guest,p.asset,p.storage_key,l.download,e.until
 FROM photo_event_proofs p JOIN photo_open_events e USING(code)
 JOIN photo_guest_requests q USING(code) JOIN photo_guest_releases l USING(ticket,asset)
 WHERE q.withdrawn=0 AND l.suppressed=0;
