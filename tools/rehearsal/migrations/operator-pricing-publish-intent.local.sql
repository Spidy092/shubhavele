-- Optional disposable local rehearsal only; never apply to deployed D1.
-- Existing private draft migrations 0001, 0002, 0003 must be present.
CREATE TABLE local_pricing_publish_scopes (
 subject TEXT PRIMARY KEY,
 action TEXT NOT NULL CHECK(action='pricing.publish'),
 granted_by TEXT NOT NULL,
 granted_at INTEGER NOT NULL CHECK(granted_at>0),
 revoked_at INTEGER
) STRICT;
CREATE TRIGGER local_pricing_publish_scope_changes BEFORE UPDATE ON local_pricing_publish_scopes
WHEN NEW.subject<>OLD.subject OR NEW.action<>OLD.action OR NEW.granted_at<OLD.granted_at
 OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL AND NEW.granted_at<=OLD.revoked_at)
BEGIN SELECT RAISE(ABORT,'Publish scope chronology'); END;
CREATE TRIGGER local_pricing_publish_scope_no_delete BEFORE DELETE ON local_pricing_publish_scopes
BEGIN SELECT RAISE(ABORT,'Revoke the local Publish scope'); END;
CREATE TRIGGER local_pricing_publish_subject_disabled AFTER UPDATE OF active ON operator_native_subject
WHEN NEW.active=0
BEGIN UPDATE local_pricing_publish_scopes SET revoked_at=COALESCE(revoked_at,CAST(unixepoch('subsec')*1000 AS INTEGER)) WHERE subject=NEW.user_id; END;
CREATE TRIGGER local_pricing_publish_subject_removed BEFORE DELETE ON operator_native_subject
BEGIN UPDATE local_pricing_publish_scopes SET revoked_at=COALESCE(revoked_at,CAST(unixepoch('subsec')*1000 AS INTEGER)) WHERE subject=OLD.user_id; END;

-- The recorded intent is a private immutable receipt, not publication.
CREATE TABLE local_pricing_publish_intents (
 operation_id TEXT PRIMARY KEY CHECK(length(operation_id)=36),
 actor_subject TEXT NOT NULL,
 offer_id TEXT NOT NULL CHECK(offer_id IN ('standard-invitation','premium-invitation','signature-invitation')),
 private_revision INTEGER NOT NULL CHECK(private_revision BETWEEN 1 AND 9007199254740991),
 expected_public_version INTEGER NOT NULL CHECK(expected_public_version BETWEEN 0 AND 9007199254740990),
 selling_amount_paisa INTEGER NOT NULL CHECK(selling_amount_paisa BETWEEN 1 AND 9007199254740991),
 reference_amount_paisa INTEGER CHECK(reference_amount_paisa BETWEEN selling_amount_paisa AND 9007199254740991),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0)
) STRICT;
CREATE TRIGGER local_pricing_publish_intent_source BEFORE INSERT ON local_pricing_publish_intents
WHEN NOT EXISTS(SELECT 1 FROM operator_native_price_versions v WHERE v.offer_id=NEW.offer_id AND v.revision=NEW.private_revision
 AND v.revision=(SELECT MAX(w.revision) FROM operator_native_price_versions w WHERE w.offer_id=v.offer_id)
 AND v.family='invitation' AND v.billing_basis='one-time' AND v.draft_terms_version=1 AND v.initial_hosting_months=12
 AND v.draft_advertised_price_version=1 AND v.advertised_total_tax_inclusive=1
 AND (v.tax_treatment IS NULL OR v.tax_treatment='inclusive')
 AND v.amount_paisa=NEW.selling_amount_paisa AND v.reference_amount_paisa IS NEW.reference_amount_paisa)
BEGIN SELECT RAISE(ABORT,'Invalid local publication selection'); END;
CREATE TRIGGER local_pricing_publish_intent_no_update BEFORE UPDATE ON local_pricing_publish_intents
BEGIN SELECT RAISE(ABORT,'Immutable local publication selection'); END;
CREATE TRIGGER local_pricing_publish_intent_no_delete BEFORE DELETE ON local_pricing_publish_intents
BEGIN SELECT RAISE(ABORT,'Immutable local publication selection'); END;
