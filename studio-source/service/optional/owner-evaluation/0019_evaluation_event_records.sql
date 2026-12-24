-- Evaluation-only private planning records, after 0018. Never apply 0007 here.
-- Do not create an event QR, invitation, recipient grant, guest or biometric table.
CREATE TABLE photo_evaluation_event_guard(ok INTEGER NOT NULL CHECK(ok=1));
INSERT INTO photo_evaluation_event_guard SELECT
 ((SELECT type FROM sqlite_schema WHERE name='photo_studio_memberships')='view'
 AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='photo_evaluation_grants')
 AND NOT EXISTS(SELECT 1 FROM photo_verified_purchases)
 AND NOT EXISTS(SELECT 1 FROM photo_team_operators)
 AND NOT EXISTS(SELECT 1 FROM sqlite_schema WHERE name IN ('photo_events','photo_guest_requests','photo_guest_releases'))
 AND (SELECT count(*) FROM photo_studios)=(SELECT count(*) FROM photo_evaluation_grants)
 AND (SELECT count(*) FROM photo_studios)<=1);
DROP TABLE photo_evaluation_event_guard;
CREATE TABLE photo_evaluation_events(
 code TEXT PRIMARY KEY CHECK(length(code)=36),
 studio_id TEXT NOT NULL REFERENCES photo_evaluation_grants(studio_id),
 gallery_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=1),
 owner_subject TEXT NOT NULL,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 until INTEGER NOT NULL CHECK(until>created_at AND until<=created_at+86400),
 closed_at INTEGER CHECK(closed_at IS NULL OR closed_at>=created_at),
 FOREIGN KEY(studio_id,gallery_id,version) REFERENCES photo_gallery_revisions(studio_id,gallery_id,version)
);
CREATE INDEX photo_eval_events_history ON photo_evaluation_events(studio_id,until DESC,code DESC);
-- The time-aware membership view is the sole read/write authority. The
-- foreign key to the immutable evaluation grant is only referential integrity.
CREATE TRIGGER photo_eval_event_valid BEFORE INSERT ON photo_evaluation_events
WHEN NEW.closed_at IS NOT NULL OR NEW.created_at<>unixepoch()
 OR NOT EXISTS(SELECT 1 FROM photo_evaluation_grants g JOIN photo_studio_memberships m
 ON m.studio_id=g.studio_id AND m.subject=g.owner_subject AND m.active=1
 WHERE g.studio_id=NEW.studio_id AND g.owner_subject=NEW.owner_subject AND NEW.until<=g.expires_at)
 OR NEW.version<>(SELECT max(r.version) FROM photo_gallery_revisions r WHERE r.studio_id=NEW.studio_id AND r.gallery_id=NEW.gallery_id)
BEGIN SELECT RAISE(ABORT,'Active evaluation owner and current revision required'); END;
CREATE TRIGGER photo_eval_event_close_only BEFORE UPDATE ON photo_evaluation_events
WHEN OLD.closed_at IS NOT NULL OR NEW.closed_at IS NULL OR NEW.closed_at<>unixepoch()
 OR NEW.code<>OLD.code OR NEW.studio_id<>OLD.studio_id OR NEW.gallery_id<>OLD.gallery_id
 OR NEW.version<>OLD.version OR NEW.owner_subject<>OLD.owner_subject OR NEW.created_at<>OLD.created_at OR NEW.until<>OLD.until
 OR OLD.until<=unixepoch()
 OR NOT EXISTS(SELECT 1 FROM photo_evaluation_grants g JOIN photo_studio_memberships m
 ON m.studio_id=g.studio_id AND m.subject=g.owner_subject AND m.active=1
 WHERE g.studio_id=OLD.studio_id AND g.owner_subject=OLD.owner_subject)
BEGIN SELECT RAISE(ABORT,'Event record may only be closed by an active evaluation owner'); END;
CREATE TRIGGER photo_eval_event_keep BEFORE DELETE ON photo_evaluation_events
BEGIN SELECT RAISE(ABORT,'Event record retained'); END;
