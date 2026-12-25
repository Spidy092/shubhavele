-- Optional D13 Studio customer review, approval and handover history schema.
-- Every approval binds strictly to actor_id, work_version, content_digest, and approved_at.
-- Revised work requires fresh review; history is append-only.

CREATE TABLE IF NOT EXISTS handover_deliverables (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  designated_customer_id TEXT NOT NULL,
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  current_digest TEXT NOT NULL CHECK (length(current_digest) = 64 AND current_digest NOT GLOB '*[^0-9a-f]*'),
  state TEXT NOT NULL CHECK (state IN ('draft_in_review', 'changes_requested', 'approved', 'delivered')),
  approved_version INTEGER,
  approved_digest TEXT,
  approved_by TEXT,
  approved_at INTEGER,
  delivered_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_handover_customer
  ON handover_deliverables (designated_customer_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS handover_history (
  id TEXT PRIMARY KEY,
  deliverable_id TEXT NOT NULL REFERENCES handover_deliverables(id),
  studio_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('studio', 'customer', 'support')),
  action TEXT NOT NULL CHECK (action IN ('submitted_revision', 'approved', 'changes_requested', 'delivered', 'override_denied')),
  work_version INTEGER NOT NULL,
  content_digest TEXT NOT NULL,
  note TEXT,
  recorded_at INTEGER NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_handover_history_no_update
  BEFORE UPDATE ON handover_history
  BEGIN SELECT RAISE(ABORT, 'handover_history is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_handover_history_no_delete
  BEFORE DELETE ON handover_history
  BEGIN SELECT RAISE(ABORT, 'handover_history is append-only'); END;
