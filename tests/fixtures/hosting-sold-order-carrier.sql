-- Disposable local rehearsal only. No production migration or payment change.
CREATE TABLE local_hosting_calendar_order_pin (
 order_id TEXT PRIMARY KEY REFERENCES payment_orders(id),
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 paid_revision_id TEXT NOT NULL REFERENCES revisions(id),
 offer_id TEXT NOT NULL CHECK(offer_id IN ('standard-invitation','premium-invitation','signature-invitation')),
 offer_version INTEGER NOT NULL CHECK(offer_version BETWEEN 1 AND 9007199254740991),
 amount_paisa INTEGER NOT NULL CHECK(amount_paisa>=100),
 currency TEXT NOT NULL CHECK(currency='INR'),
 months INTEGER NOT NULL CHECK(months=12),
 calendar TEXT NOT NULL CHECK(calendar='Asia/Kolkata'),
 order_created_at INTEGER NOT NULL CHECK(order_created_at>0)
) STRICT;
CREATE TRIGGER local_hosting_calendar_order_pin_source BEFORE INSERT ON local_hosting_calendar_order_pin
WHEN EXISTS(SELECT 1 FROM local_hosting_calendar_order_pin p WHERE p.order_id=NEW.order_id)
 OR NOT EXISTS(SELECT 1 FROM payment_orders o JOIN revisions r ON r.id=o.revision_id AND r.invitation_id=o.invitation_id
 WHERE o.id=NEW.order_id AND o.invitation_id=NEW.invitation_id AND o.revision_id=NEW.paid_revision_id
 AND o.amount_paisa=NEW.amount_paisa AND o.currency=NEW.currency AND o.created_at=NEW.order_created_at
 AND o.provider='cashfree_sandbox' AND o.state IN ('creating','active') AND o.paid_at IS NULL
 AND o.hosting_offer IS NULL AND o.hosting_days IS NULL
 AND NOT EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=o.invitation_id))
BEGIN SELECT RAISE(ABORT,'Invalid calendar order pin'); END;
CREATE TRIGGER local_hosting_calendar_order_pin_no_update BEFORE UPDATE ON local_hosting_calendar_order_pin
BEGIN SELECT RAISE(ABORT,'Immutable calendar order pin'); END;
CREATE TRIGGER local_hosting_calendar_order_pin_no_delete BEFORE DELETE ON local_hosting_calendar_order_pin
BEGIN SELECT RAISE(ABORT,'Immutable calendar order pin'); END;
