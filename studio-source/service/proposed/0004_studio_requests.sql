-- Studio D1 only, after 0003. Enable STUDIO_REQUESTS only after schema review.
CREATE TABLE photo_studio_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 applicant TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
 submitted_at INTEGER NOT NULL DEFAULT (unixepoch()),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','declined','withdrawn')),
 decided_by TEXT,
 decided_at INTEGER,
 studio_id TEXT UNIQUE REFERENCES photo_studios(id),
 CHECK ((state='pending')=(decided_by IS NULL)),
 CHECK ((state='pending')=(decided_at IS NULL)),
 CHECK ((state='approved')=(studio_id IS NOT NULL)),
 CHECK (state='pending' OR (state='withdrawn')=(applicant=decided_by))
);
CREATE UNIQUE INDEX photo_request_pending ON photo_studio_requests(applicant) WHERE state='pending';
CREATE INDEX photo_request_queue ON photo_studio_requests(state,id);
CREATE INDEX photo_request_history ON photo_studio_requests(applicant,id);
CREATE TRIGGER photo_request_final BEFORE UPDATE ON photo_studio_requests
WHEN OLD.state!='pending' OR NEW.id!=OLD.id OR NEW.applicant!=OLD.applicant OR NEW.name!=OLD.name OR NEW.submitted_at!=OLD.submitted_at
BEGIN SELECT RAISE(ABORT,'Request is immutable'); END;
CREATE TRIGGER photo_request_keep BEFORE DELETE ON photo_studio_requests
BEGIN SELECT RAISE(ABORT,'Request history is immutable'); END;
