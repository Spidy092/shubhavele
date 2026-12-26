-- Optional application D1 metadata only. Depends on custom-build-handoff/0001.sql.
-- Initial assignment attribution is not an authorization decision or grant.
CREATE TABLE custom_build_case_initial_assignments (
  case_id TEXT PRIMARY KEY NOT NULL REFERENCES custom_build_cases(case_id)
    CHECK(length(case_id) BETWEEN 1 AND 128 AND case_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  case_handoff_id TEXT NOT NULL
    CHECK(length(case_handoff_id) BETWEEN 1 AND 128 AND case_handoff_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  assignment_id TEXT NOT NULL UNIQUE
    CHECK(length(assignment_id) BETWEEN 1 AND 128 AND assignment_id NOT GLOB '*[^A-Za-z0-9_-]*'),
  assigned_subject TEXT NOT NULL
    CHECK(length(assigned_subject) BETWEEN 1 AND 128 AND assigned_subject NOT GLOB '*[^A-Za-z0-9_-]*'),
  recorded_by TEXT NOT NULL
    CHECK(length(recorded_by) BETWEEN 1 AND 128 AND recorded_by NOT GLOB '*[^A-Za-z0-9_-]*'),
  authority_ref TEXT NOT NULL
    CHECK(length(authority_ref) BETWEEN 1 AND 128 AND authority_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
  recorded_at INTEGER NOT NULL
    CHECK(typeof(recorded_at)='integer' AND recorded_at BETWEEN 0 AND 8640000000000000)
);

CREATE TRIGGER custom_build_assignment_exact_case
BEFORE INSERT ON custom_build_case_initial_assignments
WHEN NOT EXISTS (
  SELECT 1 FROM custom_build_cases c
  WHERE c.case_id=NEW.case_id AND c.handoff_id=NEW.case_handoff_id
    AND c.recorded_at<=NEW.recorded_at
)
BEGIN SELECT RAISE(ABORT, 'Initial assignment case identity unavailable'); END;

-- Includes INSERT OR REPLACE, not just ordinary duplicate insert.
CREATE TRIGGER custom_build_assignment_no_replacement
BEFORE INSERT ON custom_build_case_initial_assignments
WHEN EXISTS (
  SELECT 1 FROM custom_build_case_initial_assignments a
  WHERE a.case_id=NEW.case_id OR a.assignment_id=NEW.assignment_id
)
BEGIN SELECT RAISE(ABORT, 'Initial assignment already recorded'); END;

CREATE TRIGGER custom_build_assignment_immutable
BEFORE UPDATE ON custom_build_case_initial_assignments
BEGIN SELECT RAISE(ABORT, 'Initial assignment is immutable'); END;

-- No blanket deletion veto. Retention and erasure need separately approved
-- handling; removal is not a way to reassign or gain authority.
