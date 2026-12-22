-- Review-only Phase 5 private studio schema. Not an active migration.
-- This is an album's immutable source pin, not album layout, an access grant,
-- a rights record, an original asset, or a hosted proof.
CREATE TABLE photo_album_selection_pins (
  studio_id TEXT NOT NULL, project_id TEXT NOT NULL, album_id TEXT NOT NULL,
  gallery_id TEXT NOT NULL, version INTEGER NOT NULL,
  approval_id TEXT NOT NULL, approved_at TEXT NOT NULL,
  selection_sha256 TEXT NOT NULL
    CHECK(length(selection_sha256)=64 AND selection_sha256 NOT GLOB '*[^a-f0-9]*'),
  PRIMARY KEY(studio_id, project_id, album_id),
  FOREIGN KEY(studio_id, project_id) REFERENCES photo_projects(studio_id, id),
  FOREIGN KEY(studio_id, gallery_id, version)
    REFERENCES photo_couple_final(studio_id, gallery_id, version),
  FOREIGN KEY(studio_id, gallery_id, version, approval_id)
    REFERENCES photo_review_grants(studio_id, gallery_id, version, id)
);
CREATE TRIGGER photo_album_selection_pins_no_update
  BEFORE UPDATE ON photo_album_selection_pins
  BEGIN SELECT RAISE(ABORT, 'Album selection pins are immutable'); END;
