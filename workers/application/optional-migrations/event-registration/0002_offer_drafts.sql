-- Review-only isolated organizer draft versions. NEVER the available offer
-- source. No actual seller, admission, payment, settlement or payout grant.
-- @statement
CREATE TABLE event_registration_offer_draft_versions (
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
 event_key TEXT NOT NULL CHECK(length(event_key) BETWEEN 1 AND 128),
 version INTEGER NOT NULL CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991),
 state TEXT NOT NULL CHECK(state='draft-disabled'),
 config_ref TEXT NOT NULL CHECK(length(config_ref)=64 AND config_ref NOT GLOB '*[^0-9a-f]*'),
 policy_revision INTEGER NOT NULL CHECK(typeof(policy_revision)='integer' AND policy_revision BETWEEN 1 AND 9007199254740991),
 policy_recorded_at INTEGER NOT NULL CHECK(typeof(policy_recorded_at)='integer' AND policy_recorded_at>=0),
 policy_observed_at INTEGER NOT NULL CHECK(typeof(policy_observed_at)='integer' AND policy_observed_at>=policy_recorded_at),
 currency TEXT NOT NULL CHECK(currency='INR'), precision INTEGER NOT NULL CHECK(precision=2),
 ticket_minor INTEGER NOT NULL CHECK(typeof(ticket_minor)='integer' AND ticket_minor BETWEEN 1 AND 9007199254740991),
 fee_minor INTEGER NOT NULL CHECK(typeof(fee_minor)='integer' AND fee_minor BETWEEN 0 AND 9007199254740991),
 fee_payer TEXT NOT NULL CHECK(fee_payer IN ('attendee','organizer')),
 fee_basis TEXT NOT NULL CHECK(fee_basis IN ('per_ticket','per_registration')),
 capacity INTEGER NOT NULL CHECK(typeof(capacity)='integer' AND capacity BETWEEN 1 AND 9007199254740991),
 quantity_limit INTEGER NOT NULL CHECK(typeof(quantity_limit)='integer' AND quantity_limit BETWEEN 1 AND capacity),
 reservation_ttl_ms INTEGER NOT NULL CHECK(typeof(reservation_ttl_ms)='integer' AND reservation_ttl_ms BETWEEN 1 AND 8640000000000000),
 registration_deadline_ms INTEGER NOT NULL CHECK(typeof(registration_deadline_ms)='integer' AND registration_deadline_ms>created_at AND registration_deadline_ms<=8640000000000000),
 created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at>=policy_observed_at),
 PRIMARY KEY(invitation_id,owner_id,event_key,version)
);
-- @statement
CREATE TRIGGER event_registration_draft_no_update BEFORE UPDATE ON event_registration_offer_draft_versions
BEGIN SELECT RAISE(ABORT,'immutable registration draft'); END;
-- @statement
CREATE TRIGGER event_registration_draft_revision BEFORE INSERT ON event_registration_offer_draft_versions
WHEN NEW.version<>COALESCE((SELECT max(v.version) FROM event_registration_offer_draft_versions v WHERE v.invitation_id=NEW.invitation_id AND v.owner_id=NEW.owner_id AND v.event_key=NEW.event_key),0)+1
BEGIN SELECT RAISE(ABORT,'registration draft version conflict'); END;
