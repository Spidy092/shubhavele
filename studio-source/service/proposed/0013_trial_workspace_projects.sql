-- Optional Studio-D1-only data namespace. Not paid provisioning, identity or authority.
-- Only the future trusted reviewed application receipt adapter may record workspace metadata.
-- request_id is the external application trial snapshot key; cross-D1 FK is not possible.
CREATE TABLE studio_trial_workspaces (
  workspace_id TEXT PRIMARY KEY NOT NULL CHECK(length(workspace_id) BETWEEN 1 AND 128),
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id) BETWEEN 1 AND 128),
  owner_subject TEXT NOT NULL CHECK(length(owner_subject) BETWEEN 1 AND 300),
  request_created_at INTEGER NOT NULL CHECK(typeof(request_created_at)='integer' AND request_created_at BETWEEN 0 AND 8640000000000000),
  policy_observed_at INTEGER NOT NULL CHECK(typeof(policy_observed_at)='integer' AND policy_observed_at BETWEEN request_created_at AND 8640000000000000),
  reviewed_at INTEGER NOT NULL CHECK(typeof(reviewed_at)='integer' AND reviewed_at BETWEEN policy_observed_at AND 8640000000000000),
  started_at INTEGER NOT NULL CHECK(typeof(started_at)='integer' AND started_at BETWEEN reviewed_at AND 8640000000000000),
  expires_at INTEGER NOT NULL CHECK(typeof(expires_at)='integer' AND expires_at BETWEEN 0 AND 8640000000000000),
  duration_days INTEGER NOT NULL CHECK(typeof(duration_days)='integer' AND duration_days BETWEEN 1 AND 90),
  storage_bytes INTEGER NOT NULL CHECK(typeof(storage_bytes)='integer' AND storage_bytes BETWEEN 1 AND 107374182400),
  photo_limit INTEGER NOT NULL CHECK(typeof(photo_limit)='integer' AND photo_limit BETWEEN 1 AND 9007199254740991),
  seat_limit INTEGER NOT NULL CHECK(typeof(seat_limit)='integer' AND seat_limit BETWEEN 1 AND 9007199254740991),
  project_limit INTEGER NOT NULL CHECK(typeof(project_limit)='integer' AND project_limit BETWEEN 1 AND 9007199254740991),
  CHECK(expires_at=started_at+duration_days*86400000)
);

-- Protect the exact workspace/request and pinned policy from replacement and mutation.
CREATE TRIGGER studio_trial_workspace_no_duplicate BEFORE INSERT ON studio_trial_workspaces
WHEN EXISTS(SELECT 1 FROM studio_trial_workspaces WHERE workspace_id=NEW.workspace_id OR request_id=NEW.request_id)
BEGIN SELECT RAISE(ABORT,'Trial workspace already recorded'); END;
CREATE TRIGGER studio_trial_workspace_no_update BEFORE UPDATE ON studio_trial_workspaces
BEGIN SELECT RAISE(ABORT,'Trial workspace metadata is immutable'); END;

CREATE TABLE studio_trial_projects (
  project_id TEXT PRIMARY KEY NOT NULL CHECK(length(project_id) BETWEEN 1 AND 128),
  workspace_id TEXT NOT NULL REFERENCES studio_trial_workspaces(workspace_id),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160 AND trim(name)=name),
  created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at BETWEEN 0 AND 8640000000000000),
  UNIQUE(workspace_id,project_id)
);
CREATE TRIGGER studio_trial_project_no_duplicate BEFORE INSERT ON studio_trial_projects
WHEN EXISTS(SELECT 1 FROM studio_trial_projects WHERE project_id=NEW.project_id)
BEGIN SELECT RAISE(ABORT,'Trial project already recorded'); END;
CREATE TRIGGER studio_trial_project_insert_bound BEFORE INSERT ON studio_trial_projects
WHEN NOT EXISTS(
  SELECT 1 FROM studio_trial_workspaces w WHERE w.workspace_id=NEW.workspace_id
    AND NEW.created_at>=w.started_at AND NEW.created_at<w.expires_at
    AND (SELECT count(*) FROM studio_trial_projects p WHERE p.workspace_id=w.workspace_id)<w.project_limit
)
BEGIN SELECT RAISE(ABORT,'Trial project capacity or window unavailable'); END;
CREATE TRIGGER studio_trial_project_stable BEFORE UPDATE OF project_id,workspace_id,created_at ON studio_trial_projects
WHEN NEW.project_id<>OLD.project_id OR NEW.workspace_id<>OLD.workspace_id OR NEW.created_at<>OLD.created_at
BEGIN SELECT RAISE(ABORT,'Trial project identity is immutable'); END;

-- No delete veto: separately reviewed retention/erasure/conversion owns deletion.
-- No seat allocation or authority table: owner_subject metadata accounts for the one owner seat.
