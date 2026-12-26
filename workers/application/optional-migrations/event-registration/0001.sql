-- Local engineering proposal only. Not an active migration, checkout, ticket,
-- admission grant, refund, settlement or RSVP/hosting entitlement.
-- @statement
CREATE TABLE event_registration_offer_versions (
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
 event_key TEXT NOT NULL CHECK(length(event_key) BETWEEN 1 AND 128),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 currency TEXT NOT NULL CHECK(currency='INR'),
 precision INTEGER NOT NULL CHECK(precision=2),
 ticket_minor INTEGER NOT NULL CHECK(typeof(ticket_minor)='integer' AND ticket_minor BETWEEN 1 AND 9007199254740991),
 fee_minor INTEGER NOT NULL CHECK(typeof(fee_minor)='integer' AND fee_minor BETWEEN 0 AND 9007199254740991),
 fee_payer TEXT NOT NULL CHECK(fee_payer IN ('attendee','organizer')),
 fee_basis TEXT NOT NULL CHECK(fee_basis IN ('per_ticket','per_registration')),
 capacity INTEGER NOT NULL CHECK(typeof(capacity)='integer' AND capacity BETWEEN 1 AND 9007199254740991),
 quantity_limit INTEGER NOT NULL CHECK(typeof(quantity_limit)='integer' AND quantity_limit BETWEEN 1 AND capacity),
 reservation_ttl_ms INTEGER NOT NULL CHECK(typeof(reservation_ttl_ms)='integer' AND reservation_ttl_ms BETWEEN 1 AND 8640000000000000),
 PRIMARY KEY(invitation_id,event_key,revision)
);
-- @statement
CREATE TRIGGER event_registration_offer_no_update BEFORE UPDATE ON event_registration_offer_versions
BEGIN SELECT RAISE(ABORT,'immutable registration offer'); END;
-- @statement
CREATE TRIGGER event_registration_offer_no_replace BEFORE INSERT ON event_registration_offer_versions
WHEN EXISTS(SELECT 1 FROM event_registration_offer_versions o WHERE o.invitation_id=NEW.invitation_id AND o.event_key=NEW.event_key AND o.revision=NEW.revision)
BEGIN SELECT RAISE(ABORT,'immutable registration offer'); END;
-- @statement
CREATE TABLE event_registration_reservations (
 reservation_id TEXT PRIMARY KEY NOT NULL,
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 owner_id TEXT NOT NULL,
 event_key TEXT NOT NULL,
 attendee_scope TEXT NOT NULL CHECK(length(attendee_scope) BETWEEN 1 AND 256),
 intent_id TEXT NOT NULL CHECK(length(intent_id)=36),
 offer_revision INTEGER NOT NULL,
 quote_ref TEXT NOT NULL CHECK(length(quote_ref)=64 AND quote_ref NOT GLOB '*[^0-9a-f]*'),
 quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 1 AND 9007199254740991),
 currency TEXT NOT NULL CHECK(currency='INR'), precision INTEGER NOT NULL CHECK(precision=2),
 ticket_subtotal_minor INTEGER NOT NULL CHECK(typeof(ticket_subtotal_minor)='integer' AND ticket_subtotal_minor BETWEEN 1 AND 9007199254740991),
 fee_total_minor INTEGER NOT NULL CHECK(typeof(fee_total_minor)='integer' AND fee_total_minor BETWEEN 0 AND 9007199254740991),
 fee_payer TEXT NOT NULL CHECK(fee_payer IN ('attendee','organizer')),
 fee_basis TEXT NOT NULL CHECK(fee_basis IN ('per_ticket','per_registration')),
 guest_payable_minor INTEGER NOT NULL CHECK(typeof(guest_payable_minor)='integer' AND guest_payable_minor BETWEEN 1 AND 9007199254740991),
 created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at>0),
 expires_at INTEGER NOT NULL CHECK(typeof(expires_at)='integer' AND expires_at>created_at AND expires_at<=8640000000000000),
 UNIQUE(invitation_id,event_key,attendee_scope,intent_id),
 FOREIGN KEY(invitation_id,event_key,offer_revision) REFERENCES event_registration_offer_versions(invitation_id,event_key,revision),
 CHECK(guest_payable_minor=ticket_subtotal_minor+CASE WHEN fee_payer='attendee' THEN fee_total_minor ELSE 0 END)
);
-- @statement
CREATE INDEX event_registration_capacity ON event_registration_reservations(invitation_id,event_key,expires_at);
-- @statement
CREATE TRIGGER event_registration_reservation_no_update BEFORE UPDATE ON event_registration_reservations
BEGIN SELECT RAISE(ABORT,'immutable registration reservation'); END;
-- @statement
CREATE TRIGGER event_registration_reservation_no_replace BEFORE INSERT ON event_registration_reservations
WHEN EXISTS(SELECT 1 FROM event_registration_reservations r WHERE r.reservation_id=NEW.reservation_id OR (r.invitation_id=NEW.invitation_id AND r.event_key=NEW.event_key AND r.attendee_scope=NEW.attendee_scope AND r.intent_id=NEW.intent_id))
BEGIN SELECT RAISE(ABORT,'immutable registration reservation'); END;
