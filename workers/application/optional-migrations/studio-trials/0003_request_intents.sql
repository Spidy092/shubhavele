-- Optional pending request receipt ledger. Apply only after reviewed 0001;
-- no new eligibility, authority, trial state or policy snapshot is created here.
CREATE TABLE studio_trial_request_intents (
 applicant_id TEXT NOT NULL,
 intent_key TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE REFERENCES studio_trial_requests(id),
 studio_name TEXT NOT NULL CHECK(length(studio_name) BETWEEN 2 AND 120),
 limits_configured INTEGER NOT NULL CHECK(limits_configured IN (0,1)),
 submitted_at INTEGER NOT NULL CHECK(submitted_at>=0),
 PRIMARY KEY(applicant_id,intent_key)
);
CREATE TRIGGER studio_trial_request_intent_exact
 BEFORE INSERT ON studio_trial_request_intents
 WHEN EXISTS(SELECT 1 FROM studio_trial_request_intents WHERE applicant_id=NEW.applicant_id AND intent_key=NEW.intent_key OR request_id=NEW.request_id)
 OR NOT EXISTS(SELECT 1 FROM studio_trial_requests WHERE id=NEW.request_id AND applicant_id=NEW.applicant_id
   AND studio_name=NEW.studio_name AND state='pending_review' AND created_at=NEW.submitted_at
   AND NEW.limits_configured=(trial_duration_days IS NOT NULL AND trial_storage_limit_mb IS NOT NULL AND trial_seat_limit IS NOT NULL))
 BEGIN SELECT RAISE(ABORT,'Invalid or duplicate trial intent receipt'); END;
CREATE TRIGGER studio_trial_request_intent_no_update
 BEFORE UPDATE ON studio_trial_request_intents
 BEGIN SELECT RAISE(ABORT,'Trial intent receipt is immutable'); END;
-- No unconditional DELETE trigger: reviewed D10 retention remains separate.
