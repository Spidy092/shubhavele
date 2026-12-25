-- Optional D09 customer support and custom build request intake schema.
-- Complements workers/application/support-case.mjs (internal assigned case transitions).
-- Requests never authorize charges or guarantee deadlines.

CREATE TABLE IF NOT EXISTS support_intake_requests (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL,
  client_request_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('self_service_help', 'studio_assistance', 'platform_technical', 'custom_build_inquiry')),
  routing_queue TEXT NOT NULL CHECK (routing_queue IN ('self_service', 'studio_team', 'platform_engineering', 'custom_builds')),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 3 AND 160),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 10 AND 4000),
  related_site_id TEXT,
  related_studio_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('submitted', 'acknowledged', 'routed', 'closed')),
  acknowledgement_code TEXT NOT NULL UNIQUE,
  authorizes_charge INTEGER NOT NULL DEFAULT 0 CHECK (authorizes_charge = 0),
  guarantees_deadline INTEGER NOT NULL DEFAULT 0 CHECK (guarantees_deadline = 0),
  resolution_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER,
  UNIQUE (requester_id, client_request_id)
);

CREATE INDEX IF NOT EXISTS idx_support_intake_requester
  ON support_intake_requests (requester_id, created_at DESC);

CREATE TABLE IF NOT EXISTS support_intake_events (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES support_intake_requests(id),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('submitted', 'acknowledged', 'routed', 'closed')),
  previous_state TEXT,
  next_state TEXT NOT NULL,
  note TEXT,
  recorded_at INTEGER NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_support_intake_events_no_update
  BEFORE UPDATE ON support_intake_events
  BEGIN SELECT RAISE(ABORT, 'support_intake_events is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_support_intake_events_no_delete
  BEFORE DELETE ON support_intake_events
  BEGIN SELECT RAISE(ABORT, 'support_intake_events is append-only'); END;
