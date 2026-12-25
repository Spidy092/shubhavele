-- Optional separate trial metadata, dependent on proposed 0013.
-- No paid Studio ID, object reference, upload route, permission or provider.
-- Gallery/current-proof rows are future trusted display metadata only;
-- this migration does not issue a settled proof.
CREATE TABLE studio_trial_proof_galleries (
  workspace_id TEXT NOT NULL CHECK(length(workspace_id) BETWEEN 1 AND 128),
  project_id TEXT NOT NULL CHECK(length(project_id) BETWEEN 1 AND 128),
  gallery_id TEXT NOT NULL CHECK(length(gallery_id) BETWEEN 1 AND 128),
  created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at BETWEEN 0 AND 8640000000000000),
  PRIMARY KEY(workspace_id,project_id,gallery_id),
  FOREIGN KEY(workspace_id,project_id) REFERENCES studio_trial_projects(workspace_id,project_id)
);

CREATE TABLE studio_trial_proofs (
  workspace_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  gallery_id TEXT NOT NULL,
  asset_id TEXT NOT NULL CHECK(length(asset_id) BETWEEN 1 AND 128),
  revision_ref TEXT NOT NULL CHECK(length(revision_ref) BETWEEN 1 AND 128),
  normalized_bytes INTEGER NOT NULL CHECK(typeof(normalized_bytes)='integer' AND normalized_bytes BETWEEN 1 AND 107374182400),
  recorded_at INTEGER NOT NULL CHECK(typeof(recorded_at)='integer' AND recorded_at BETWEEN 0 AND 8640000000000000),
  PRIMARY KEY(workspace_id,project_id,gallery_id,asset_id),
  FOREIGN KEY(workspace_id,project_id,gallery_id) REFERENCES studio_trial_proof_galleries(workspace_id,project_id,gallery_id)
);

-- A reservation is not a stored proof. Keeping the current row unchanged
-- during replacement retains the old bytes until actual confirmed settlement
-- and cleanup are separately integrated.
CREATE TABLE studio_trial_proof_reservations (
  reservation_id TEXT PRIMARY KEY NOT NULL CHECK(length(reservation_id) BETWEEN 1 AND 128),
  workspace_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  gallery_id TEXT NOT NULL,
  asset_id TEXT NOT NULL CHECK(length(asset_id) BETWEEN 1 AND 128),
  kind TEXT NOT NULL CHECK(kind IN ('new','replacement')),
  expected_revision_ref TEXT CHECK(length(expected_revision_ref) BETWEEN 1 AND 128),
  normalized_bytes INTEGER NOT NULL CHECK(typeof(normalized_bytes)='integer' AND normalized_bytes BETWEEN 1 AND 107374182400),
  observed_at INTEGER NOT NULL CHECK(typeof(observed_at)='integer' AND observed_at BETWEEN 0 AND 8640000000000000),
  CHECK((kind='new' AND expected_revision_ref IS NULL) OR (kind='replacement' AND expected_revision_ref IS NOT NULL)),
  UNIQUE(workspace_id,project_id,gallery_id,asset_id),
  FOREIGN KEY(workspace_id,project_id,gallery_id) REFERENCES studio_trial_proof_galleries(workspace_id,project_id,gallery_id)
);

-- Gallery identity is stable within the independently assigned trial project.
CREATE TRIGGER studio_trial_proof_gallery_no_duplicate BEFORE INSERT ON studio_trial_proof_galleries
WHEN EXISTS(SELECT 1 FROM studio_trial_proof_galleries g WHERE g.workspace_id=NEW.workspace_id AND g.project_id=NEW.project_id AND g.gallery_id=NEW.gallery_id)
BEGIN SELECT RAISE(ABORT,'Trial proof gallery already recorded'); END;

CREATE TRIGGER studio_trial_proof_gallery_stable BEFORE UPDATE ON studio_trial_proof_galleries
BEGIN SELECT RAISE(ABORT,'Trial proof gallery metadata is immutable'); END;

-- Prevent INSERT OR REPLACE from rewriting current or pending metadata.
CREATE TRIGGER studio_trial_proof_no_duplicate BEFORE INSERT ON studio_trial_proofs
WHEN EXISTS(SELECT 1 FROM studio_trial_proofs p WHERE p.workspace_id=NEW.workspace_id AND p.project_id=NEW.project_id AND p.gallery_id=NEW.gallery_id AND p.asset_id=NEW.asset_id)
BEGIN SELECT RAISE(ABORT,'Trial proof metadata already recorded'); END;

CREATE TRIGGER studio_trial_proof_reservation_no_duplicate BEFORE INSERT ON studio_trial_proof_reservations
WHEN EXISTS(SELECT 1 FROM studio_trial_proof_reservations r WHERE r.reservation_id=NEW.reservation_id OR
  (r.workspace_id=NEW.workspace_id AND r.project_id=NEW.project_id AND r.gallery_id=NEW.gallery_id AND r.asset_id=NEW.asset_id))
BEGIN SELECT RAISE(ABORT,'Trial proof reservation already recorded'); END;

-- A single conditional insert applies workspace-wide pinned capacities to
-- a project/gallery-scoped tuple. Pending replacements use a byte reserve
-- but not an additional photo tuple. New and replacement bytes are reserved
-- in full while any current proof still exists.
CREATE TRIGGER studio_trial_proof_reservation_bound BEFORE INSERT ON studio_trial_proof_reservations
WHEN NOT EXISTS(
  SELECT 1 FROM studio_trial_workspaces w
  JOIN studio_trial_projects p ON p.workspace_id=w.workspace_id AND p.project_id=NEW.project_id
  JOIN studio_trial_proof_galleries g ON g.workspace_id=p.workspace_id AND g.project_id=p.project_id AND g.gallery_id=NEW.gallery_id
  WHERE w.workspace_id=NEW.workspace_id
    AND NEW.observed_at>=w.started_at AND NEW.observed_at>=p.created_at AND NEW.observed_at>=g.created_at
    AND NEW.observed_at<w.expires_at
    AND (
      (NEW.kind='new' AND NOT EXISTS(SELECT 1 FROM studio_trial_proofs x WHERE x.workspace_id=NEW.workspace_id AND x.project_id=NEW.project_id AND x.gallery_id=NEW.gallery_id AND x.asset_id=NEW.asset_id))
      OR (NEW.kind='replacement' AND EXISTS(SELECT 1 FROM studio_trial_proofs x WHERE x.workspace_id=NEW.workspace_id AND x.project_id=NEW.project_id AND x.gallery_id=NEW.gallery_id AND x.asset_id=NEW.asset_id AND x.revision_ref=NEW.expected_revision_ref AND x.recorded_at<=NEW.observed_at))
    )
    AND w.photo_limit >=
      (SELECT count(*) FROM studio_trial_proofs x WHERE x.workspace_id=w.workspace_id)
      + (SELECT count(*) FROM studio_trial_proof_reservations r WHERE r.workspace_id=w.workspace_id AND r.kind='new')
      + CASE WHEN NEW.kind='new' THEN 1 ELSE 0 END
    AND w.storage_bytes >=
      (SELECT coalesce(sum(normalized_bytes),0) FROM studio_trial_proofs x WHERE x.workspace_id=w.workspace_id)
      + (SELECT coalesce(sum(normalized_bytes),0) FROM studio_trial_proof_reservations r WHERE r.workspace_id=w.workspace_id)
      + NEW.normalized_bytes
)
BEGIN SELECT RAISE(ABORT,'Trial proof reservation capacity or window unavailable'); END;

CREATE TRIGGER studio_trial_proof_reservation_immutable BEFORE UPDATE ON studio_trial_proof_reservations
BEGIN SELECT RAISE(ABORT,'Trial proof reservation metadata is immutable'); END;

-- No release/settlement or delete operation is introduced. Future reviewed
-- receipt reconciliation and retention/erasure/conversion own those actions.
