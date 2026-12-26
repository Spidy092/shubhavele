-- Optional canonical application D1 relationship ledger, after 0002 invitations.
-- No existing invitation owner, membership, access, approval or publication is altered.
CREATE TABLE project_invitation_requests (
 id TEXT PRIMARY KEY NOT NULL,
 studio_id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 intent_key TEXT NOT NULL,
 requested_by TEXT NOT NULL,
 scope_observed_at INTEGER NOT NULL CHECK(scope_observed_at>=0),
 created_at INTEGER NOT NULL CHECK(created_at>=scope_observed_at),
 UNIQUE(studio_id,client_id,project_id,intent_key)
);
CREATE TABLE project_invitation_events (
 request_id TEXT NOT NULL REFERENCES project_invitation_requests(id),
 event_ref TEXT NOT NULL,
 previous_event_ref TEXT,
 sequence INTEGER NOT NULL CHECK(sequence>=1),
 state TEXT NOT NULL CHECK(state IN ('customer_approved','linked','rejected','canceled','withdrawn')),
 actor_subject TEXT NOT NULL,
 actor_kind TEXT NOT NULL CHECK(actor_kind IN ('studio','customer')),
 invitation_id TEXT REFERENCES invitations(id),
 customer_subject TEXT,
 scope_observed_at INTEGER,
 recorded_at INTEGER NOT NULL CHECK(recorded_at>=0),
 PRIMARY KEY(request_id,event_ref),
 UNIQUE(request_id,sequence),
 UNIQUE(request_id,previous_event_ref),
 FOREIGN KEY(request_id,previous_event_ref) REFERENCES project_invitation_events(request_id,event_ref),
 CHECK((invitation_id IS NULL)=(customer_subject IS NULL)),
 CHECK((state='canceled')=(invitation_id IS NULL)),
 CHECK((actor_kind='studio')=(scope_observed_at IS NOT NULL)),
 CHECK(scope_observed_at IS NULL OR (scope_observed_at>=0 AND scope_observed_at<=recorded_at)),
 CHECK((state IN ('linked','rejected','canceled') AND actor_kind='studio') OR
       (state='customer_approved' AND actor_kind='customer') OR state='withdrawn')
);
CREATE INDEX project_invitation_requests_scope ON project_invitation_requests(studio_id,client_id,project_id,id);
CREATE INDEX project_invitation_events_invitation ON project_invitation_events(invitation_id,request_id,sequence);
CREATE TRIGGER project_invitation_request_immutable
 BEFORE UPDATE ON project_invitation_requests
 BEGIN SELECT RAISE(ABORT,'Relationship request history is immutable'); END;
CREATE TRIGGER project_invitation_request_no_replace
 BEFORE INSERT ON project_invitation_requests
 WHEN EXISTS(SELECT 1 FROM project_invitation_requests WHERE id=NEW.id OR
  (studio_id=NEW.studio_id AND client_id=NEW.client_id AND project_id=NEW.project_id AND intent_key=NEW.intent_key))
 BEGIN SELECT RAISE(ABORT,'Relationship request already recorded'); END;
CREATE TRIGGER project_invitation_event_immutable
 BEFORE UPDATE ON project_invitation_events
 BEGIN SELECT RAISE(ABORT,'Relationship event history is immutable'); END;
CREATE TRIGGER project_invitation_event_no_replace
 BEFORE INSERT ON project_invitation_events
 WHEN EXISTS(SELECT 1 FROM project_invitation_events WHERE request_id=NEW.request_id AND
  (event_ref=NEW.event_ref OR sequence=NEW.sequence OR previous_event_ref=NEW.previous_event_ref))
 BEGIN SELECT RAISE(ABORT,'Relationship event already recorded'); END;
-- Retention/deletion remains separately reviewed; no unconditional delete trigger.
