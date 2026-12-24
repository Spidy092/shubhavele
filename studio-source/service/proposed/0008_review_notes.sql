-- Isolated private review pilot after 0003. No shared migrations.
ALTER TABLE photo_review_grants ADD COLUMN notes_json TEXT NOT NULL DEFAULT '[]'
 CHECK (json_valid(notes_json) AND json_type(notes_json)='array');
CREATE TRIGGER photo_final_notes_locked BEFORE UPDATE OF notes_json ON photo_review_grants
WHEN EXISTS(SELECT 1 FROM photo_couple_final WHERE grant_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Approved notes are immutable'); END;
