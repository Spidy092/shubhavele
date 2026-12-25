-- Disposable REQ-092 relationship-data fixture only. Do not apply to
-- default migrations or use these rows as current authorization, consent or custody.
CREATE TABLE fixture_project_invitation_associations (
  studio_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  invitation_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('project-created','customer-approved-existing')),
  receipt_ref TEXT NOT NULL,
  receipt_recorded_at INTEGER NOT NULL CHECK(receipt_recorded_at >= 0),
  PRIMARY KEY(studio_id, project_id, invitation_id),
  UNIQUE(origin, receipt_ref),
  FOREIGN KEY(studio_id, project_id) REFERENCES photo_projects(studio_id,id),
  FOREIGN KEY(studio_id, client_id) REFERENCES photo_clients(studio_id,id)
);
CREATE INDEX fixture_project_invitation_associations_by_client
  ON fixture_project_invitation_associations(studio_id,client_id,project_id,invitation_id);
