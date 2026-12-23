-- Independent Photo Studio pilot database. Do not apply to the invitation builder.
PRAGMA foreign_keys = ON;

CREATE TABLE photo_studios (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  purchase_reference TEXT NOT NULL UNIQUE,
  owner_subject TEXT NOT NULL,
  provisioned_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE photo_studio_memberships (
  studio_id TEXT NOT NULL REFERENCES photo_studios(id),
  subject TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (studio_id, subject)
);
CREATE INDEX photo_studio_memberships_by_subject
  ON photo_studio_memberships(subject, active, studio_id);

CREATE TABLE photo_clients (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL REFERENCES photo_studios(id),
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
  FOREIGN KEY (studio_id, created_by) REFERENCES photo_studio_memberships(studio_id, subject),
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
  FOREIGN KEY (studio_id, created_by) REFERENCES photo_studio_memberships(studio_id, subject),
  PRIMARY KEY (studio_id, gallery_id, version)
);

CREATE TRIGGER photo_gallery_revisions_no_update
  BEFORE UPDATE ON photo_gallery_revisions
  BEGIN SELECT RAISE(ABORT, 'photo gallery revisions are immutable'); END;
CREATE TRIGGER photo_gallery_approvals_no_update
  BEFORE UPDATE ON photo_gallery_approvals
  BEGIN SELECT RAISE(ABORT, 'photo gallery approvals are immutable'); END;
