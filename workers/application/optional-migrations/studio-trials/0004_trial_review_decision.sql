-- Optional application D1 reviewer-decision receipt, after 0001/0002/0003.
-- Metadata only. A future existing authorized team caller must compare all five
-- terms and six source revisions/times to the actual snapshot reviewed and
-- establish reviewer authority before recording. No state transition or access.
CREATE TABLE studio_trial_review_decisions (
  decision_id TEXT PRIMARY KEY NOT NULL CHECK(length(decision_id) BETWEEN 1 AND 128 AND decision_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  request_id TEXT NOT NULL UNIQUE REFERENCES studio_trial_policy_snapshots(request_id),
  snapshot_observed_at INTEGER NOT NULL CHECK(typeof(snapshot_observed_at)='integer' AND snapshot_observed_at BETWEEN 0 AND 8640000000000000),
  reviewer_subject TEXT NOT NULL CHECK(length(reviewer_subject) BETWEEN 1 AND 128 AND reviewer_subject NOT GLOB '*[^A-Za-z0-9_-]*'),
  reviewed_at INTEGER NOT NULL CHECK(typeof(reviewed_at)='integer' AND reviewed_at BETWEEN snapshot_observed_at AND 8640000000000000),
  decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
  intended_workspace_id TEXT UNIQUE CHECK(intended_workspace_id IS NULL OR (length(intended_workspace_id) BETWEEN 1 AND 128 AND intended_workspace_id NOT GLOB '*[^A-Za-z0-9_-]*')),
  CHECK((decision='approved' AND intended_workspace_id IS NOT NULL) OR
        (decision='rejected' AND intended_workspace_id IS NULL))
);

-- The stored immutable snapshot is referenced directly. Pending/proposed terms
-- alone never represent an approved decision; a reviewed receipt is distinct.
CREATE TRIGGER studio_trial_review_decision_exact BEFORE INSERT ON studio_trial_review_decisions
WHEN NOT EXISTS(
  SELECT 1 FROM studio_trial_policy_snapshots p JOIN studio_trial_requests r ON r.id=p.request_id
  WHERE p.request_id=NEW.request_id AND p.observed_at=NEW.snapshot_observed_at
    AND r.state='pending_review' AND r.email_verified_at_request=1 AND r.auto_promoted=0
    AND r.reviewed_at IS NULL AND r.reviewed_by IS NULL
    AND r.trial_started_at IS NULL AND r.trial_expires_at IS NULL
    AND typeof(r.created_at)='integer' AND r.created_at BETWEEN 0 AND p.observed_at
    AND NEW.reviewed_at>=p.observed_at
)
BEGIN SELECT RAISE(ABORT,'Trial review decision snapshot or chronology mismatch'); END;

-- Prevent a second decision or replacement of any existing receipt by key,
-- request, or intended workspace (including INSERT OR REPLACE).
CREATE TRIGGER studio_trial_review_decision_no_duplicate BEFORE INSERT ON studio_trial_review_decisions
WHEN EXISTS(SELECT 1 FROM studio_trial_review_decisions
  WHERE decision_id=NEW.decision_id OR request_id=NEW.request_id OR intended_workspace_id=NEW.intended_workspace_id)
BEGIN SELECT RAISE(ABORT,'Trial review decision already recorded'); END;
CREATE TRIGGER studio_trial_review_decision_no_update BEFORE UPDATE ON studio_trial_review_decisions
BEGIN SELECT RAISE(ABORT,'Trial review decision is immutable'); END;

-- No unconditional deletion veto. Existing FK requires receipt before snapshot
-- deletion; separately reviewed retention may remove records in that order.
