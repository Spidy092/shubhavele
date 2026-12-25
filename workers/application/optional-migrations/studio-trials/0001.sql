-- Optional D17/D19 Studio trial request schema.
-- Unset duration/storage/seat limits remain NULL until configured by Super Admin.
-- Production Studio access ALWAYS requires explicit team approval (auto_promoted = 0).

CREATE TABLE IF NOT EXISTS studio_trial_requests (
  id TEXT PRIMARY KEY,
  applicant_id TEXT NOT NULL,
  studio_name TEXT NOT NULL CHECK (length(studio_name) BETWEEN 2 AND 120),
  email_verified_at_request INTEGER NOT NULL CHECK (email_verified_at_request = 1),
  state TEXT NOT NULL CHECK (state IN ('pending_review', 'trial_active', 'trial_expired', 'approved_for_production', 'rejected')),
  trial_duration_days INTEGER CHECK (trial_duration_days IS NULL OR trial_duration_days > 0),
  trial_storage_limit_mb INTEGER CHECK (trial_storage_limit_mb IS NULL OR trial_storage_limit_mb > 0),
  trial_seat_limit INTEGER CHECK (trial_seat_limit IS NULL OR trial_seat_limit > 0),
  auto_promoted INTEGER NOT NULL DEFAULT 0 CHECK (auto_promoted = 0),
  trial_started_at INTEGER,
  trial_expires_at INTEGER,
  reviewed_by TEXT,
  reviewed_at INTEGER,
  review_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_studio_trials_applicant
  ON studio_trial_requests (applicant_id, created_at DESC);
