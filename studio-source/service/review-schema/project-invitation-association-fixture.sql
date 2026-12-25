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

-- Observed lifecycle receipts for the same exact relationship. Fixture only:
-- these are not approval credentials, effective permissions or live status.
CREATE TABLE fixture_project_invitation_association_events (
  event_ref TEXT PRIMARY KEY NOT NULL,
  association_ref TEXT NOT NULL,
  studio_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  invitation_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('project-created','customer-approved-existing')),
  status TEXT NOT NULL CHECK(status IN ('requested','recorded','rejected','canceled','withdrawn')),
  previous_event_ref TEXT,
  recorded_at INTEGER NOT NULL CHECK(recorded_at >= 0),
  sequence INTEGER NOT NULL CHECK(sequence >= 1),
  UNIQUE(association_ref,sequence),
  UNIQUE(previous_event_ref),
  FOREIGN KEY(previous_event_ref) REFERENCES fixture_project_invitation_association_events(event_ref),
  FOREIGN KEY(studio_id, project_id) REFERENCES photo_projects(studio_id,id),
  FOREIGN KEY(studio_id, client_id) REFERENCES photo_clients(studio_id,id)
);
CREATE INDEX fixture_project_invitation_association_events_by_project
  ON fixture_project_invitation_association_events(studio_id,client_id,project_id,association_ref,sequence);
CREATE TRIGGER fixture_project_invitation_association_events_no_update
 BEFORE UPDATE ON fixture_project_invitation_association_events
 BEGIN
  SELECT RAISE(ABORT,'association event history is immutable');
 END;
CREATE TRIGGER fixture_project_invitation_association_events_no_delete
 BEFORE DELETE ON fixture_project_invitation_association_events
 BEGIN
  SELECT RAISE(ABORT,'association event history is immutable');
 END;
