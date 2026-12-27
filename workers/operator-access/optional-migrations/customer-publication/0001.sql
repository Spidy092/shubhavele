-- Optional, operator D1 only. Requires existing operator access and 0004.
-- No default rows, grants, foreign databases or automatic activation.
CREATE TABLE customer_policy_publications (
  kind TEXT NOT NULL CHECK(kind IN ('planning','suggestions','registrationDraft')),
  revision INTEGER NOT NULL CHECK(revision>0),
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  actor TEXT NOT NULL REFERENCES operator_subjects(subject),
  operation TEXT NOT NULL UNIQUE,
  recorded_at INTEGER NOT NULL CHECK(recorded_at>0),
  PRIMARY KEY(kind,revision)
);
CREATE TRIGGER customer_publication_sequence BEFORE INSERT ON customer_policy_publications
WHEN NEW.revision <> 1+coalesce((SELECT max(revision) FROM customer_policy_publications WHERE kind=NEW.kind),0)
 OR EXISTS(SELECT 1 FROM customer_policy_publications WHERE operation=NEW.operation)
BEGIN SELECT RAISE(ABORT,'Invalid publication revision'); END;
CREATE TRIGGER customer_publication_audit AFTER INSERT ON customer_policy_publications
BEGIN
 INSERT INTO operator_audit_log(event_type,actor_subject,target_subject,action,reason,recorded_at)
 VALUES('authorize_allow',NEW.actor,NEW.actor,'dashboard.read','customer_policy:'||NEW.kind||':'||NEW.revision,NEW.recorded_at);
END;
CREATE TRIGGER customer_publication_no_update BEFORE UPDATE ON customer_policy_publications
BEGIN SELECT RAISE(ABORT,'Immutable publication'); END;
CREATE TRIGGER customer_publication_no_delete BEFORE DELETE ON customer_policy_publications
BEGIN SELECT RAISE(ABORT,'Immutable publication'); END;
