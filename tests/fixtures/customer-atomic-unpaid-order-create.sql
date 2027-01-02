-- NONSHIPPING disposable local APP D1 only. This schema is not a payment
-- provider, commercial authority, checkout route, actual migration or grant.
-- The 30-minute interval is the existing synthetic Cashfree order transport
-- lifecycle (payments.mjs ORDER_DURATION_MS), NOT quote validity policy.
CREATE TABLE local_atomic_unpaid_order_intents (
 operation_id TEXT PRIMARY KEY CHECK(length(operation_id)=36 AND substr(operation_id,9,1)='-' AND substr(operation_id,14,1)='-'
 AND substr(operation_id,19,1)='-' AND substr(operation_id,24,1)='-' AND substr(operation_id,15,1)='4'
 AND substr(operation_id,20,1) IN ('8','9','a','b') AND length(replace(operation_id,'-',''))=32
 AND replace(operation_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 order_id TEXT NOT NULL UNIQUE CHECK(order_id='shv_'||replace(operation_id,'-','')),
 owner_id TEXT NOT NULL REFERENCES user(id),
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 revision_id TEXT NOT NULL REFERENCES revisions(id),
 draft_version INTEGER NOT NULL CHECK(draft_version BETWEEN 1 AND 9007199254740991),
 offer_id TEXT NOT NULL CHECK(offer_id='standard-invitation'),
 offer_version INTEGER NOT NULL CHECK(offer_version BETWEEN 1 AND 9007199254740991),
 amount_paisa INTEGER NOT NULL CHECK(amount_paisa BETWEEN 100 AND 100000000),
 currency TEXT NOT NULL CHECK(currency='INR'),
 reference_amount_paisa INTEGER CHECK(reference_amount_paisa>amount_paisa AND reference_amount_paisa<=9007199254740991),
 months INTEGER NOT NULL CHECK(months=12),
 start_basis TEXT NOT NULL CHECK(start_basis='first-successful-publication'),
 advertised_tax_inclusive INTEGER NOT NULL CHECK(advertised_tax_inclusive=1),
 created_at INTEGER NOT NULL CHECK(created_at>0),
 expires_at INTEGER NOT NULL CHECK(expires_at=created_at+1800000)
) STRICT;
-- Source protection exists in addition to the helper's conditional INSERT.
-- Mapping is fixture-only Naadu V1/no-media to standard, not real eligibility.
CREATE TRIGGER local_atomic_unpaid_order_source BEFORE INSERT ON local_atomic_unpaid_order_intents
WHEN EXISTS(SELECT 1 FROM local_atomic_unpaid_order_intents q WHERE q.operation_id=NEW.operation_id)
 OR EXISTS(SELECT 1 FROM payment_orders o WHERE o.id=NEW.order_id OR o.idempotency_key=NEW.operation_id
 OR (o.invitation_id=NEW.invitation_id AND o.state IN ('creating','active','paid_pending')))
 OR EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=NEW.invitation_id)
 OR EXISTS(SELECT 1 FROM media m WHERE m.invitation_id=NEW.invitation_id)
 OR NOT EXISTS(SELECT 1 FROM invitations i JOIN revisions r ON r.invitation_id=i.id
 JOIN user u ON u.id=i.owner_id
 WHERE i.id=NEW.invitation_id AND i.owner_id=NEW.owner_id AND u.emailVerified=1
 AND r.id=NEW.revision_id AND i.draft_version=NEW.draft_version AND r.draft_version=NEW.draft_version
 AND i.template_id='naadu' AND json_extract(r.snapshot,'$.templateId')='naadu'
 AND json_extract(r.snapshot,'$._versions.schema')=1 AND json_extract(r.snapshot,'$._versions.template')=1
 AND json_extract(r.snapshot,'$._versions.renderer')=1)
 OR NOT EXISTS(SELECT 1 FROM local_pricing_atomic_decisions d
 WHERE d.offer_id=NEW.offer_id AND d.version=NEW.offer_version AND d.action='publish'
 AND d.version=(SELECT MAX(v.version) FROM local_pricing_atomic_decisions v WHERE v.offer_id=d.offer_id)
 AND d.currency=NEW.currency AND d.selling_amount_paisa=NEW.amount_paisa
 AND d.reference_amount_paisa IS NEW.reference_amount_paisa AND d.hosting_calendar_months=NEW.months
 AND d.hosting_start_basis=NEW.start_basis AND d.advertised_total_tax_inclusive=NEW.advertised_tax_inclusive)
BEGIN SELECT RAISE(ABORT,'Invalid local unpaid order intent'); END;
-- Plain INSERTs, no OR IGNORE: either child write fails => the whole
-- intent/order/pin statement rolls back; no orphan order or partial receipt.
CREATE TRIGGER local_atomic_unpaid_order_allocate AFTER INSERT ON local_atomic_unpaid_order_intents
BEGIN
 INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at)
 VALUES(NEW.order_id,NEW.invitation_id,NEW.revision_id,NEW.amount_paisa,NEW.currency,'cashfree_sandbox',NEW.operation_id,'creating',NEW.created_at,NEW.expires_at);
 INSERT INTO local_hosting_calendar_order_pin(order_id,invitation_id,paid_revision_id,offer_id,offer_version,amount_paisa,currency,months,calendar,order_created_at)
 VALUES(NEW.order_id,NEW.invitation_id,NEW.revision_id,NEW.offer_id,NEW.offer_version,NEW.amount_paisa,NEW.currency,NEW.months,'Asia/Kolkata',NEW.created_at);
END;
CREATE TRIGGER local_atomic_unpaid_order_no_update BEFORE UPDATE ON local_atomic_unpaid_order_intents
BEGIN SELECT RAISE(ABORT,'Immutable local unpaid order intent'); END;
CREATE TRIGGER local_atomic_unpaid_order_no_delete BEFORE DELETE ON local_atomic_unpaid_order_intents
BEGIN SELECT RAISE(ABORT,'Immutable local unpaid order intent'); END;
