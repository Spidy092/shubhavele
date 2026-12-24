-- Founder DB only; never apply to a paid DB. Existing paid deployments have
-- real tables with these names; CREATE VIEW deliberately errors on that schema.
CREATE VIEW photo_studios AS SELECT id,'Founder QA workspace' AS name,owner_subject FROM founder_qa_active;
CREATE VIEW photo_studio_memberships AS SELECT id AS studio_id,owner_subject AS subject,1 AS active FROM founder_qa_active;
CREATE UNIQUE INDEX founder_qa_subject_key ON founder_qa_grants(id,owner_subject);
-- Canonical Studio collection/approval schema from 0001. Only ownership FKs
-- target noncommercial grant keys instead of paid workspace/member records.
CREATE TABLE photo_clients (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL REFERENCES founder_qa_grants(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (studio_id, id)
);
CREATE INDEX photo_clients_by_studio ON photo_clients(studio_id, created_at, id);

CREATE TABLE photo_projects (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (studio_id, client_id) REFERENCES photo_clients(studio_id, id),
  UNIQUE (studio_id, id)
);
CREATE INDEX photo_projects_by_studio ON photo_projects(studio_id, created_at, id);

CREATE TABLE photo_galleries (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (studio_id, project_id) REFERENCES photo_projects(studio_id, id),
  UNIQUE (studio_id, id)
);
CREATE INDEX photo_galleries_by_studio ON photo_galleries(studio_id, created_at, id);

-- Metadata only: asset references are not storage keys or evidence of media delivery.
CREATE TABLE photo_gallery_revisions (
  studio_id TEXT NOT NULL,
  gallery_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  items_json TEXT NOT NULL CHECK (json_valid(items_json) AND json_type(items_json) = 'array'),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (studio_id, gallery_id) REFERENCES photo_galleries(studio_id, id),
  FOREIGN KEY (studio_id, created_by) REFERENCES founder_qa_grants(id, owner_subject),
  PRIMARY KEY (studio_id, gallery_id, version)
);

-- This is staff confirmation of a revision, not recipient approval or publication.
CREATE TABLE photo_gallery_approvals (
  studio_id TEXT NOT NULL,
  gallery_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  selected_ids_json TEXT NOT NULL CHECK (json_valid(selected_ids_json) AND json_type(selected_ids_json) = 'array'),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (studio_id, gallery_id, version) REFERENCES photo_gallery_revisions(studio_id, gallery_id, version),
  FOREIGN KEY (studio_id, created_by) REFERENCES founder_qa_grants(id, owner_subject),
  PRIMARY KEY (studio_id, gallery_id, version)
);

CREATE TRIGGER photo_gallery_revisions_no_update
  BEFORE UPDATE ON photo_gallery_revisions
  BEGIN SELECT RAISE(ABORT, 'photo gallery revisions are immutable'); END;
CREATE TRIGGER photo_gallery_approvals_no_update
  BEFORE UPDATE ON photo_gallery_approvals
  BEGIN SELECT RAISE(ABORT, 'photo gallery approvals are immutable'); END;

CREATE TABLE founder_qa_workspace_log(
 grant_id TEXT NOT NULL REFERENCES founder_qa_grants(id), seq INTEGER NOT NULL, kind TEXT NOT NULL,
 actor TEXT NOT NULL, at INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(grant_id,seq)
) STRICT;
CREATE TRIGGER fqa_log_guard BEFORE INSERT ON founder_qa_workspace_log WHEN NOT EXISTS(
 SELECT 1 FROM founder_qa_active a WHERE a.id=NEW.grant_id AND a.owner_subject=NEW.actor
 AND NEW.seq BETWEEN 1 AND a.max_workspace_actions
 AND NEW.seq=1+coalesce((SELECT max(seq) FROM founder_qa_workspace_log WHERE grant_id=a.id),0))
 BEGIN SELECT RAISE(ABORT,'Founder workspace unavailable or full'); END;
CREATE TRIGGER fqa_log_immutable BEFORE UPDATE ON founder_qa_workspace_log BEGIN SELECT RAISE(ABORT,'Immutable workspace history');END;
CREATE TRIGGER fqa_log_nodelete BEFORE DELETE ON founder_qa_workspace_log BEGIN SELECT RAISE(ABORT,'Immutable workspace history');END;
CREATE TRIGGER fqa_count_clients AFTER INSERT ON photo_clients
 BEGIN INSERT INTO founder_qa_workspace_log(grant_id,seq,kind,actor) VALUES(NEW.studio_id,
 coalesce((SELECT max(seq) FROM founder_qa_workspace_log WHERE grant_id=NEW.studio_id),0)+1,
 'clients',(SELECT owner_subject FROM founder_qa_grants WHERE id=NEW.studio_id)); END;
CREATE TRIGGER fqa_count_projects AFTER INSERT ON photo_projects
 BEGIN INSERT INTO founder_qa_workspace_log(grant_id,seq,kind,actor) VALUES(NEW.studio_id,
 coalesce((SELECT max(seq) FROM founder_qa_workspace_log WHERE grant_id=NEW.studio_id),0)+1,
 'projects',(SELECT owner_subject FROM founder_qa_grants WHERE id=NEW.studio_id)); END;
CREATE TRIGGER fqa_count_galleries AFTER INSERT ON photo_galleries
 BEGIN INSERT INTO founder_qa_workspace_log(grant_id,seq,kind,actor) VALUES(NEW.studio_id,
 coalesce((SELECT max(seq) FROM founder_qa_workspace_log WHERE grant_id=NEW.studio_id),0)+1,
 'galleries',(SELECT owner_subject FROM founder_qa_grants WHERE id=NEW.studio_id)); END;
CREATE TRIGGER fqa_count_gallery_revisions AFTER INSERT ON photo_gallery_revisions
 BEGIN INSERT INTO founder_qa_workspace_log(grant_id,seq,kind,actor) VALUES(NEW.studio_id,
 coalesce((SELECT max(seq) FROM founder_qa_workspace_log WHERE grant_id=NEW.studio_id),0)+1,
 'gallery_revisions',(SELECT owner_subject FROM founder_qa_grants WHERE id=NEW.studio_id)); END;
CREATE TRIGGER fqa_count_gallery_approvals AFTER INSERT ON photo_gallery_approvals
 BEGIN INSERT INTO founder_qa_workspace_log(grant_id,seq,kind,actor) VALUES(NEW.studio_id,
 coalesce((SELECT max(seq) FROM founder_qa_workspace_log WHERE grant_id=NEW.studio_id),0)+1,
 'gallery_approvals',(SELECT owner_subject FROM founder_qa_grants WHERE id=NEW.studio_id)); END;
