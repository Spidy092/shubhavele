-- Disposable Phase 5 fixtures only. Never add to active Studio migrations.
-- The rights below are injected by the test harness, not a role-policy decision.
CREATE TABLE fixture_album_layout_authority (
 studio_id TEXT NOT NULL, project_id TEXT NOT NULL, subject TEXT NOT NULL,
 may_edit INTEGER NOT NULL CHECK (may_edit IN(0,1)),
 may_approve INTEGER NOT NULL CHECK (may_approve IN(0,1)),
 PRIMARY KEY (studio_id, project_id, subject),
 FOREIGN KEY (studio_id, project_id) REFERENCES photo_projects(studio_id,id),
 FOREIGN KEY (studio_id, subject) REFERENCES photo_studio_memberships(studio_id,subject)
);
CREATE TABLE fixture_album_layout_revisions (
 studio_id TEXT NOT NULL, project_id TEXT NOT NULL, album_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK (revision>0),
 selection_sha256 TEXT NOT NULL, layout_sha256 TEXT NOT NULL,
 layout_json TEXT NOT NULL CHECK (json_valid(layout_json) AND json_type(layout_json)='object'),
 saved_by TEXT NOT NULL, saved_at TEXT NOT NULL,
 PRIMARY KEY (studio_id, project_id, album_id, revision),
 UNIQUE (studio_id, project_id, album_id, revision, layout_sha256),
 FOREIGN KEY (studio_id, project_id, album_id)
   REFERENCES photo_album_selection_pins(studio_id,project_id,album_id),
 FOREIGN KEY (studio_id, saved_by) REFERENCES photo_studio_memberships(studio_id,subject)
);
CREATE TRIGGER fixture_album_layout_revisions_immutable
 BEFORE UPDATE ON fixture_album_layout_revisions
 BEGIN SELECT RAISE(ABORT,'Album layout revision is immutable'); END;
CREATE TABLE fixture_album_layout_approvals (
 studio_id TEXT NOT NULL, project_id TEXT NOT NULL, album_id TEXT NOT NULL,
 revision INTEGER NOT NULL, layout_sha256 TEXT NOT NULL,
 approved_by TEXT NOT NULL, approved_at TEXT NOT NULL,
 PRIMARY KEY (studio_id, project_id, album_id, revision),
 FOREIGN KEY (studio_id, project_id, album_id, revision, layout_sha256)
   REFERENCES fixture_album_layout_revisions(studio_id,project_id,album_id,revision,layout_sha256),
 FOREIGN KEY (studio_id, approved_by) REFERENCES photo_studio_memberships(studio_id,subject)
);
CREATE TRIGGER fixture_album_layout_approvals_immutable
 BEFORE UPDATE ON fixture_album_layout_approvals
 BEGIN SELECT RAISE(ABORT,'Album layout approval is immutable'); END;
