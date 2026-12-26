-- Optional application D1 custom design case identities, after support-intake/0001.sql.
-- Not a native support case or assignment/access grant. No automatic provisioning.
-- A future approved trusted caller must establish actual inquiry and authority context.
CREATE TABLE custom_build_cases (
  case_id TEXT PRIMARY KEY NOT NULL CHECK(length(case_id) BETWEEN 1 AND 128 AND case_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  intake_request_id TEXT NOT NULL UNIQUE REFERENCES support_intake_requests(id) CHECK(length(intake_request_id) BETWEEN 1 AND 128 AND intake_request_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  handoff_id TEXT NOT NULL UNIQUE CHECK(length(handoff_id) BETWEEN 1 AND 128 AND handoff_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  recorded_by TEXT NOT NULL CHECK(length(recorded_by) BETWEEN 1 AND 128 AND recorded_by NOT GLOB '*[^A-Za-z0-9_-]*'),
  authority_ref TEXT NOT NULL CHECK(length(authority_ref) BETWEEN 1 AND 128 AND authority_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
  recorded_at INTEGER NOT NULL CHECK(typeof(recorded_at)='integer' AND recorded_at BETWEEN 0 AND 8640000000000000)
);

-- Only an actual pre-handoff custom inquiry may receive a new case identity.
-- The caller's attribution is recorded metadata, not an authorization check.
CREATE TRIGGER custom_build_case_exact_intake BEFORE INSERT ON custom_build_cases
WHEN NOT EXISTS (
  SELECT 1 FROM support_intake_requests r WHERE r.id=NEW.intake_request_id
    AND r.category='custom_build_inquiry' AND r.routing_queue='custom_builds'
    AND r.state IN ('submitted','acknowledged') AND r.closed_at IS NULL
    AND r.authorizes_charge=0 AND r.guarantees_deadline=0
    AND typeof(r.created_at)='integer' AND typeof(r.updated_at)='integer'
    AND r.created_at BETWEEN 0 AND r.updated_at AND r.updated_at<=NEW.recorded_at
)
BEGIN SELECT RAISE(ABORT,'Custom build case intake unavailable'); END;

CREATE TRIGGER custom_build_case_no_duplicate BEFORE INSERT ON custom_build_cases
WHEN EXISTS (
  SELECT 1 FROM custom_build_cases c WHERE c.case_id=NEW.case_id
    OR c.intake_request_id=NEW.intake_request_id OR c.handoff_id=NEW.handoff_id
)
BEGIN SELECT RAISE(ABORT,'Custom build case identity already recorded'); END;

CREATE TRIGGER custom_build_case_no_update BEFORE UPDATE ON custom_build_cases
BEGIN SELECT RAISE(ABORT,'Custom build case identity is immutable'); END;

-- No wholesale delete veto: separately reviewed retention/erasure is required.
-- Do not use deletion/recreation as replay, reassignment or authority.
