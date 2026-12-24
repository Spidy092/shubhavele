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
