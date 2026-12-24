-- Evaluation-only additive metadata; after 0017. Do not apply to paid/founder D1.
-- Reuse ordinary booking and directory schemas. The temporary guard deliberately
-- requires the time-aware evaluation membership view and no purchase/team data.
-- Do not install 0004 or 0006: 0006 attempts BEFORE triggers on that view.
CREATE TABLE photo_evaluation_operations_guard (ok INTEGER NOT NULL CHECK(ok=1));
INSERT INTO photo_evaluation_operations_guard SELECT
 ((SELECT type FROM sqlite_schema WHERE name='photo_studio_memberships')='view'
 AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='photo_evaluation_grants')
 AND NOT EXISTS(SELECT 1 FROM photo_verified_purchases)
 AND NOT EXISTS(SELECT 1 FROM photo_team_operators)
 AND (SELECT count(*) FROM photo_studios)=(SELECT count(*) FROM photo_evaluation_grants)
 AND (SELECT count(*) FROM photo_studios)<=1);
DROP TABLE photo_evaluation_operations_guard;

-- Isolated Studio D1, optional after 0003. One immutable row per ceremony revision.
CREATE TABLE photo_booking_history (
 studio_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 booking_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 state TEXT NOT NULL CHECK(state IN ('enquiry','tentative','confirmed','cancelled','delivered')),
 starts INTEGER NOT NULL,
 ends INTEGER NOT NULL CHECK(ends>starts),
 crew TEXT NOT NULL CHECK(json_valid(crew) AND json_type(crew)='array'),
 details TEXT NOT NULL CHECK(json_valid(details)),
 actor TEXT NOT NULL,
 recorded INTEGER NOT NULL DEFAULT(unixepoch()),
 reason TEXT,
 PRIMARY KEY(studio_id,booking_id,revision),
 FOREIGN KEY(studio_id,project_id) REFERENCES photo_projects(studio_id,id),
 CHECK((state='cancelled')=(reason IS NOT NULL))
);
CREATE INDEX photo_calendar ON photo_booking_history(studio_id,starts,ends);
CREATE VIEW photo_current_bookings AS SELECT h.* FROM photo_booking_history h
 WHERE NOT EXISTS(SELECT 1 FROM photo_booking_history newer WHERE newer.studio_id=h.studio_id
 AND newer.booking_id=h.booking_id AND newer.revision>h.revision);
CREATE TRIGGER photo_booking_keep BEFORE DELETE ON photo_booking_history
BEGIN SELECT RAISE(ABORT,'Booking history is immutable'); END;
CREATE TRIGGER photo_booking_frozen BEFORE UPDATE ON photo_booking_history
BEGIN SELECT RAISE(ABORT,'Booking history is immutable'); END;

-- Disposable private Studio directory. Archive is an organizer filter only.
CREATE TABLE photo_directory_cards (
 studio_id TEXT NOT NULL REFERENCES photo_studios(id),
 kind TEXT NOT NULL CHECK(kind IN ('studio','client','project')),
 target TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 details TEXT NOT NULL CHECK(json_valid(details) AND json_type(details)='object'),
 updated INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(studio_id,kind,target)
);
CREATE TRIGGER photo_card_target BEFORE INSERT ON photo_directory_cards WHEN
 (NEW.kind='studio' AND NEW.target<>NEW.studio_id) OR
 (NEW.kind='client' AND NOT EXISTS(SELECT 1 FROM photo_clients WHERE studio_id=NEW.studio_id AND id=NEW.target)) OR
 (NEW.kind='project' AND NOT EXISTS(SELECT 1 FROM photo_projects WHERE studio_id=NEW.studio_id AND id=NEW.target))
BEGIN SELECT RAISE(ABORT,'Directory target unavailable'); END;
-- Cards have no transfer operation. Owner edits update revision and details only.
CREATE TRIGGER photo_card_scope_fixed BEFORE UPDATE OF studio_id,kind,target ON photo_directory_cards
WHEN OLD.studio_id<>NEW.studio_id OR OLD.kind<>NEW.kind OR OLD.target<>NEW.target
BEGIN SELECT RAISE(ABORT,'Directory target unavailable'); END;
