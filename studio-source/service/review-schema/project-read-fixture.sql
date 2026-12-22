-- Isolated fixture only; do not add to default Studio migrations.
-- One explicit read assignment for a separately approved staff member.
CREATE TABLE fixture_project_read_assignments (
 studio_id TEXT NOT NULL, project_id TEXT NOT NULL, subject TEXT NOT NULL, approved_by TEXT NOT NULL,
 valid_from INTEGER NOT NULL, valid_until INTEGER NOT NULL CHECK(valid_until>valid_from),
 revoked_at INTEGER CHECK(revoked_at IS NULL OR revoked_at>=valid_from),
 PRIMARY KEY (studio_id,project_id,subject),
 FOREIGN KEY (studio_id,project_id) REFERENCES photo_projects(studio_id,id),
 FOREIGN KEY (studio_id,subject) REFERENCES photo_studio_memberships(studio_id,subject),
 FOREIGN KEY (approved_by) REFERENCES photo_team_operators(subject)
);
CREATE INDEX fixture_project_reads_by_subject
 ON fixture_project_read_assignments(subject,studio_id,project_id);
CREATE TRIGGER fixture_project_read_approved BEFORE INSERT ON fixture_project_read_assignments
 WHEN NOT EXISTS(SELECT 1 FROM photo_team_operators WHERE subject=NEW.approved_by AND active=1)
  OR NOT EXISTS(SELECT 1 FROM photo_studio_memberships WHERE studio_id=NEW.studio_id AND subject=NEW.subject AND active=1)
 BEGIN SELECT RAISE(ABORT,'An active operator and studio membership are required'); END;
