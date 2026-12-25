-- Optional D07/D10 RSVP privacy erasure tombstone ledger.
-- Stores ONLY hashed scope identifiers (zero deleted guest names, answers, or tokens).
-- Append-only: ensures backup restoration can never resurrect withdrawn or deleted RSVP data.

CREATE TABLE IF NOT EXISTS rsvp_erasure_tombstones (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  site_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  scope_kind TEXT NOT NULL CHECK (scope_kind IN ('household', 'site_generation')),
  target_digest TEXT NOT NULL CHECK (length(target_digest) = 64 AND target_digest NOT GLOB '*[^0-9a-f]*'),
  reason TEXT NOT NULL CHECK (reason IN ('consent_withdrawal', 'owner_request', 'retention_expiry', 'privacy_erasure')),
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('owner', 'privacy_operator')),
  deleted_responses INTEGER NOT NULL DEFAULT 0,
  deleted_grants INTEGER NOT NULL DEFAULT 0,
  revoked_households INTEGER NOT NULL DEFAULT 0,
  copy_classes_json TEXT NOT NULL CHECK (json_valid(copy_classes_json)),
  recorded_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rsvp_erasure_site
  ON rsvp_erasure_tombstones (site_id, generation, recorded_ms ASC);

-- Transient per-batch authorization table: inserted at the start of an atomic erasure
-- db.batch() and deleted in the final statement of the exact same transaction so ZERO
-- household identifiers remain stored after commit.
CREATE TABLE IF NOT EXISTS rsvp_erasure_authorizations (
  tombstone_id TEXT NOT NULL REFERENCES rsvp_erasure_tombstones(id),
  site_id TEXT NOT NULL,
  generation INTEGER NOT NULL,
  household_id TEXT NOT NULL,
  PRIMARY KEY (site_id, generation, household_id)
);

CREATE TRIGGER IF NOT EXISTS trg_rsvp_erasure_no_update
  BEFORE UPDATE ON rsvp_erasure_tombstones
  BEGIN SELECT RAISE(ABORT, 'rsvp_erasure_tombstones is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_rsvp_erasure_no_delete
  BEFORE DELETE ON rsvp_erasure_tombstones
  BEGIN SELECT RAISE(ABORT, 'rsvp_erasure_tombstones is append-only'); END;

-- Replace immutable DELETE triggers narrowly so DELETE succeeds ONLY when a matching
-- tombstone-backed authorization row exists inside the current atomic erasure batch.
DROP TRIGGER IF EXISTS rsvp_response_immutable_delete;
CREATE TRIGGER rsvp_response_immutable_delete BEFORE DELETE ON rsvp_responses
  WHEN NOT EXISTS (
    SELECT 1 FROM rsvp_erasure_authorizations a
    JOIN rsvp_erasure_tombstones t ON t.id = a.tombstone_id
    WHERE a.site_id = OLD.site_id AND a.generation = OLD.generation AND a.household_id = OLD.household_id
  )
  BEGIN SELECT RAISE(ABORT, 'RSVP response immutable'); END;

DROP TRIGGER IF EXISTS rsvp_grant_immutable_delete;
CREATE TRIGGER rsvp_grant_immutable_delete BEFORE DELETE ON rsvp_grant_versions
  WHEN NOT EXISTS (
    SELECT 1 FROM rsvp_erasure_authorizations a
    JOIN rsvp_erasure_tombstones t ON t.id = a.tombstone_id
    WHERE a.site_id = OLD.site_id AND a.generation = OLD.generation AND a.household_id = OLD.household_id
  )
  BEGIN SELECT RAISE(ABORT, 'RSVP grant immutable'); END;
