-- Private Studio only. Apply after 0005. Do not roll back by reactivating memberships.
CREATE TABLE photo_workspace_events (
 studio_id TEXT NOT NULL REFERENCES photo_studios(id),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>0), paused INTEGER NOT NULL CHECK(paused IN(0,1)),
 actor TEXT NOT NULL, recorded INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(studio_id,revision)
);
CREATE VIEW photo_paused AS SELECT e.studio_id FROM photo_workspace_events e
 WHERE e.paused=1 AND e.revision=(SELECT max(latest.revision)
 FROM photo_workspace_events latest WHERE latest.studio_id=e.studio_id);
CREATE TRIGGER photo_workspace_event_order BEFORE INSERT ON photo_workspace_events
WHEN NEW.revision<=coalesce((SELECT max(revision) FROM photo_workspace_events WHERE studio_id=NEW.studio_id),0)
BEGIN SELECT RAISE(ABORT,'Workspace revision must advance'); END;
CREATE TRIGGER photo_workspace_event_fixed BEFORE UPDATE ON photo_workspace_events
BEGIN SELECT RAISE(ABORT,'Workspace history is immutable'); END;
CREATE TRIGGER photo_workspace_event_keep BEFORE DELETE ON photo_workspace_events
BEGIN SELECT RAISE(ABORT,'Workspace history is immutable'); END;
CREATE TABLE photo_paused_members (
 studio_id TEXT NOT NULL, subject TEXT NOT NULL,
 PRIMARY KEY(studio_id,subject),
 FOREIGN KEY(studio_id,subject) REFERENCES photo_studio_memberships(studio_id,subject)
);
CREATE TRIGGER photo_pause AFTER INSERT ON photo_workspace_events WHEN NEW.paused=1
BEGIN INSERT INTO photo_paused_members SELECT studio_id,subject FROM photo_studio_memberships WHERE studio_id=NEW.studio_id AND active=1; UPDATE photo_studio_memberships SET active=0 WHERE studio_id=NEW.studio_id AND active=1; UPDATE photo_review_grants SET revoked=1 WHERE studio_id=NEW.studio_id; END;
CREATE TRIGGER photo_resume AFTER INSERT ON photo_workspace_events WHEN NEW.paused=0
BEGIN UPDATE photo_studio_memberships SET active=1,updated_by=NEW.actor,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE studio_id=NEW.studio_id AND subject IN (SELECT subject FROM photo_paused_members WHERE studio_id=NEW.studio_id); DELETE FROM photo_paused_members WHERE studio_id=NEW.studio_id; END;
CREATE TRIGGER photo_pause_block BEFORE INSERT ON photo_studio_memberships WHEN EXISTS(SELECT 1 FROM photo_paused WHERE studio_id=NEW.studio_id)
BEGIN SELECT RAISE(ABORT,'Workspace suspended'); END;
CREATE TRIGGER photo_pause_reactivate_block BEFORE UPDATE OF active,studio_id ON photo_studio_memberships
WHEN NEW.active=1 AND EXISTS(SELECT 1 FROM photo_paused WHERE studio_id=NEW.studio_id)
BEGIN SELECT RAISE(ABORT,'Workspace suspended'); END;
CREATE TRIGGER photo_forget_paused_member AFTER UPDATE OF updated_at ON photo_studio_memberships WHEN NEW.active=0
BEGIN DELETE FROM photo_paused_members WHERE studio_id=NEW.studio_id AND subject=NEW.subject; END;
CREATE TABLE photo_assignments (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 studio_id TEXT NOT NULL,project_id TEXT NOT NULL,recipient TEXT NOT NULL,
 issuer TEXT NOT NULL,created INTEGER NOT NULL DEFAULT(unixepoch()),
 accepted INTEGER, revoked INTEGER,
 FOREIGN KEY(studio_id,project_id) REFERENCES photo_projects(studio_id,id)
);
CREATE UNIQUE INDEX photo_live_assignment ON photo_assignments(studio_id,project_id,recipient) WHERE revoked IS NULL;
CREATE TRIGGER photo_pause_assignments AFTER INSERT ON photo_workspace_events WHEN NEW.paused=1
BEGIN UPDATE photo_assignments SET revoked=unixepoch() WHERE studio_id=NEW.studio_id AND revoked IS NULL; END;
CREATE TRIGGER photo_remove_assignments AFTER UPDATE OF active ON photo_studio_memberships WHEN NEW.active=0
BEGIN UPDATE photo_assignments SET revoked=unixepoch() WHERE studio_id=NEW.studio_id AND (issuer=NEW.subject OR recipient=NEW.subject) AND revoked IS NULL; END;
