-- Disposable fixture only; no real contact addresses, message body, or hosted migration.
CREATE TABLE pn_event (
 studio INTEGER NOT NULL CHECK(studio>0), project INTEGER NOT NULL CHECK(project>0), event INTEGER NOT NULL CHECK(event>0),
 revision INTEGER NOT NULL CHECK(revision>0), topic TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)),
 PRIMARY KEY(studio,project,event)
) STRICT;
CREATE TRIGGER pn_event_revision BEFORE UPDATE OF revision ON pn_event WHEN NEW.revision<OLD.revision
 BEGIN SELECT RAISE(ABORT,'Event revision cannot go backwards'); END;
CREATE TABLE pn_actor (
 studio INTEGER NOT NULL CHECK(studio>0), project INTEGER NOT NULL CHECK(project>0), subject INTEGER NOT NULL CHECK(subject>0),
 operation TEXT NOT NULL, topic TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
 PRIMARY KEY(studio,project,subject,operation,topic)
) STRICT;
CREATE TABLE pn_recipient (
 studio INTEGER NOT NULL CHECK(studio>0), project INTEGER NOT NULL CHECK(project>0), recipient INTEGER NOT NULL CHECK(recipient>0),
 topic TEXT NOT NULL, channel TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
 PRIMARY KEY(studio,project,recipient,topic,channel)
) STRICT;
-- Wrong-match/removal escalation is an explicit case responsibility, not anyone
-- who happens to be a studio member. No photo, selfie, guest or complaint details.
CREATE TABLE pn_case_route (
 studio INTEGER NOT NULL, project INTEGER NOT NULL, event INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 recipient INTEGER NOT NULL CHECK(recipient>0), topic TEXT NOT NULL, channel TEXT NOT NULL,
 starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
 PRIMARY KEY(studio,project,event,revision,recipient,topic,channel),
 FOREIGN KEY(studio,project,event) REFERENCES pn_event
) STRICT;
CREATE TABLE pn_intent (
 id INTEGER PRIMARY KEY, studio INTEGER NOT NULL, project INTEGER NOT NULL, event INTEGER NOT NULL,
 revision INTEGER NOT NULL, recipient INTEGER NOT NULL, topic TEXT NOT NULL, channel TEXT NOT NULL,
 queued_by INTEGER NOT NULL CHECK(queued_by>0), queued_at INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('queued','reserved','uncertain','receipt-recorded','suppressed')),
 due_at INTEGER NOT NULL, worker INTEGER, lease_until INTEGER, attempt INTEGER NOT NULL DEFAULT 0 CHECK(attempt>=0), reservation INTEGER NOT NULL DEFAULT 0 CHECK(reservation>=0), started_at INTEGER,
 UNIQUE(studio,project,event,revision,recipient,topic,channel),
 FOREIGN KEY(studio,project,event) REFERENCES pn_event
) STRICT;
CREATE INDEX pn_due ON pn_intent(studio,project,state,due_at,id);
-- No proof of a real send. A trusted fixture feeder records the synthetic result
-- of a specific attempt. Conflicting replays are impossible; unknown means unknown.
CREATE TABLE pn_evidence (
 id INTEGER NOT NULL REFERENCES pn_intent, attempt INTEGER NOT NULL CHECK(attempt>0),
 outcome TEXT NOT NULL CHECK(outcome IN ('recorded','not-recorded')), observed_at INTEGER NOT NULL, retry_at INTEGER,
 PRIMARY KEY(id,attempt), CHECK((outcome='recorded' AND retry_at IS NULL) OR (outcome='not-recorded' AND retry_at>=observed_at AND retry_at IS NOT NULL))
) STRICT;
CREATE TRIGGER pn_evidence_current BEFORE INSERT ON pn_evidence
 WHEN NOT EXISTS(SELECT 1 FROM pn_intent WHERE id=NEW.id AND state='uncertain' AND attempt=NEW.attempt AND started_at<=NEW.observed_at)
 BEGIN SELECT RAISE(ABORT,'Attempt evidence must describe a started synthetic attempt'); END;
CREATE TRIGGER pn_evidence_immutable BEFORE UPDATE ON pn_evidence BEGIN SELECT RAISE(ABORT,'Immutable synthetic evidence'); END;
CREATE TRIGGER pn_evidence_retained BEFORE DELETE ON pn_evidence BEGIN SELECT RAISE(ABORT,'Retention rule not approved'); END;
CREATE TABLE pn_audit (
 sequence INTEGER PRIMARY KEY, id INTEGER NOT NULL REFERENCES pn_intent, from_state TEXT, to_state TEXT NOT NULL,
 actor INTEGER NOT NULL, at INTEGER NOT NULL, reason TEXT NOT NULL CHECK(reason IN
 ('create','reserve','release-unstarted','assignment-removed','initiator-removed','source-changed','case-routing-removed','begin-synthetic','receipt-verified','verified-not-recorded'))
) STRICT;
