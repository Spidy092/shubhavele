-- Optional additive D19 policy receipt; application D1 ONLY, after studio-trials/0001.sql.
-- One complete, enabled, approved snapshot; source keys are fixed by column names.
-- No legacy backfill, MB conversion, new activation, or change to trial expiry.
CREATE TABLE studio_trial_policy_snapshots (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES studio_trial_requests(id),
  observed_at INTEGER NOT NULL CHECK (typeof(observed_at) = 'integer' AND observed_at BETWEEN 0 AND 8640000000000000),
  enabled INTEGER NOT NULL CHECK (typeof(enabled) = 'integer' AND enabled = 1),
  duration_days INTEGER NOT NULL CHECK (typeof(duration_days) = 'integer' AND duration_days BETWEEN 1 AND 90),
  storage_bytes INTEGER NOT NULL CHECK (typeof(storage_bytes) = 'integer' AND storage_bytes BETWEEN 1 AND 107374182400),
  photo_limit INTEGER NOT NULL CHECK (typeof(photo_limit) = 'integer' AND photo_limit BETWEEN 1 AND 9007199254740991),
  seat_limit INTEGER NOT NULL CHECK (typeof(seat_limit) = 'integer' AND seat_limit BETWEEN 1 AND 9007199254740991),
  project_limit INTEGER NOT NULL CHECK (typeof(project_limit) = 'integer' AND project_limit BETWEEN 1 AND 9007199254740991),
  enabled_revision INTEGER NOT NULL CHECK (typeof(enabled_revision) = 'integer' AND enabled_revision BETWEEN 1 AND 9007199254740991),
  enabled_recorded_at INTEGER NOT NULL CHECK (typeof(enabled_recorded_at) = 'integer' AND enabled_recorded_at BETWEEN 0 AND observed_at),
  duration_revision INTEGER NOT NULL CHECK (typeof(duration_revision) = 'integer' AND duration_revision BETWEEN 1 AND 9007199254740991),
  duration_recorded_at INTEGER NOT NULL CHECK (typeof(duration_recorded_at) = 'integer' AND duration_recorded_at BETWEEN 0 AND observed_at),
  storage_revision INTEGER NOT NULL CHECK (typeof(storage_revision) = 'integer' AND storage_revision BETWEEN 1 AND 9007199254740991),
  storage_recorded_at INTEGER NOT NULL CHECK (typeof(storage_recorded_at) = 'integer' AND storage_recorded_at BETWEEN 0 AND observed_at),
  photo_revision INTEGER NOT NULL CHECK (typeof(photo_revision) = 'integer' AND photo_revision BETWEEN 1 AND 9007199254740991),
  photo_recorded_at INTEGER NOT NULL CHECK (typeof(photo_recorded_at) = 'integer' AND photo_recorded_at BETWEEN 0 AND observed_at),
  seat_revision INTEGER NOT NULL CHECK (typeof(seat_revision) = 'integer' AND seat_revision BETWEEN 1 AND 9007199254740991),
  seat_recorded_at INTEGER NOT NULL CHECK (typeof(seat_recorded_at) = 'integer' AND seat_recorded_at BETWEEN 0 AND observed_at),
  project_revision INTEGER NOT NULL CHECK (typeof(project_revision) = 'integer' AND project_revision BETWEEN 1 AND 9007199254740991),
  project_recorded_at INTEGER NOT NULL CHECK (typeof(project_recorded_at) = 'integer' AND project_recorded_at BETWEEN 0 AND observed_at)
);

-- The trusted future writer must establish coherent current settings and approval;
-- these constraints only preserve the values and chronology already verified.
CREATE TRIGGER studio_trial_snapshot_request_chronology
BEFORE INSERT ON studio_trial_policy_snapshots
WHEN NOT EXISTS (
  SELECT 1 FROM studio_trial_requests r
  WHERE r.id = NEW.request_id AND r.created_at <= NEW.observed_at
    AND (r.reviewed_at IS NULL OR NEW.observed_at <= r.reviewed_at)
)
BEGIN SELECT RAISE(ABORT, 'Trial policy snapshot chronology mismatch'); END;

-- Block ordinary duplicate insert, including INSERT OR REPLACE.
CREATE TRIGGER studio_trial_snapshot_no_duplicate
BEFORE INSERT ON studio_trial_policy_snapshots
WHEN EXISTS (SELECT 1 FROM studio_trial_policy_snapshots WHERE request_id = NEW.request_id)
BEGIN SELECT RAISE(ABORT, 'Trial policy snapshot already recorded'); END;

CREATE TRIGGER studio_trial_snapshot_no_update
BEFORE UPDATE ON studio_trial_policy_snapshots
BEGIN SELECT RAISE(ABORT, 'Trial policy snapshot is immutable'); END;

-- No deletion trigger: separately reviewed retention/erasure remains outside
-- this migration. Never interpret a missing snapshot as a configured trial.
