-- Additive D07/D10 migration: per-invitation opt-in RSVP and private guest management.
-- Default OFF: absence of a row in invitation_rsvp_settings means RSVP is disabled.
-- Existing invitations and static no-RSVP templates are untouched.
PRAGMA foreign_keys = ON;

CREATE TABLE invitation_rsvp_settings (
  invitation_id TEXT PRIMARY KEY REFERENCES invitations(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  deadline_at INTEGER CHECK (deadline_at IS NULL OR deadline_at > 0),
  max_guests_total INTEGER CHECK (max_guests_total IS NULL OR max_guests_total >= 0),
  consent_version TEXT,
  updated_at INTEGER NOT NULL
);

-- Authorized guest list. Raw invite tokens are NEVER stored (SHA-256 hex digest only).
CREATE TABLE invitation_rsvp_guests (
  id TEXT PRIMARY KEY,
  invitation_id TEXT NOT NULL REFERENCES invitations(id),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  token_digest TEXT NOT NULL UNIQUE CHECK (length(token_digest) = 64),
  max_party_size INTEGER NOT NULL DEFAULT 1 CHECK (max_party_size BETWEEN 1 AND 20),
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX invitation_rsvp_guests_by_inv ON invitation_rsvp_guests(invitation_id, created_at);

-- Private RSVP responses. Never exposed publicly; owner reads only their own invitation.
CREATE TABLE invitation_rsvp_responses (
  id TEXT PRIMARY KEY,
  invitation_id TEXT NOT NULL REFERENCES invitations(id),
  guest_id TEXT NOT NULL UNIQUE REFERENCES invitation_rsvp_guests(id),
  status TEXT NOT NULL CHECK (status IN ('attending', 'declined', 'withdrawn')),
  party_size INTEGER NOT NULL CHECK (party_size >= 0 AND party_size <= 20),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 100),
  consent_version TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((status = 'attending' AND party_size >= 1) OR (status IN ('declined', 'withdrawn') AND party_size = 0))
);
CREATE UNIQUE INDEX invitation_rsvp_resp_idem ON invitation_rsvp_responses(guest_id, idempotency_key);
CREATE INDEX invitation_rsvp_resp_by_inv ON invitation_rsvp_responses(invitation_id, status);
