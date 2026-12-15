-- Publication jobs serialize intent by increasing generation per invitation.
-- A separate row records the most recent verified state in R2. A queued
-- operation never changes the guest-visible object by changing the database.
CREATE TABLE publication_jobs (
  invitation_id TEXT NOT NULL REFERENCES invitations(id),
  generation INTEGER NOT NULL CHECK (generation >= 1 AND generation <= 9007199254740991),
  request_key TEXT NOT NULL,
  revision_id TEXT REFERENCES revisions(id),
  kind TEXT NOT NULL CHECK (kind IN ('live','tombstone')),
  expires_at INTEGER CHECK (expires_at IS NULL OR expires_at > 0),
  work_state TEXT NOT NULL DEFAULT 'queued' CHECK (work_state IN ('queued','running','retry','done','superseded')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at INTEGER NOT NULL,
  lease_id TEXT,
  lease_until INTEGER,
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  last_error TEXT,
  PRIMARY KEY (invitation_id, generation),
  UNIQUE (invitation_id, request_key),
  CHECK ((kind = 'live' AND revision_id IS NOT NULL) OR
         (kind = 'tombstone' AND revision_id IS NULL AND expires_at IS NULL))
);

CREATE INDEX publication_jobs_due ON publication_jobs(work_state, next_attempt_at, lease_until);

CREATE TABLE publication_live (
  invitation_id TEXT PRIMARY KEY REFERENCES invitations(id),
  public_id TEXT NOT NULL UNIQUE,
  generation INTEGER NOT NULL CHECK (generation >= 1 AND generation <= 9007199254740991),
  revision_id TEXT, -- May point to a newer revision retained in R2 but not present in a restored D1 snapshot.
  kind TEXT NOT NULL CHECK (kind IN ('live','tombstone')),
  expires_at INTEGER,
  observed_at INTEGER NOT NULL,
  CHECK ((kind = 'live' AND revision_id IS NOT NULL) OR
         (kind = 'tombstone' AND revision_id IS NULL AND expires_at IS NULL))
);
