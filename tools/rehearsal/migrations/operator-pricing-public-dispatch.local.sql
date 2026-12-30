-- Disposable local rehearsal only; never apply to production.
CREATE TABLE local_pricing_public_dispatch (
 operation_id TEXT PRIMARY KEY CHECK(length(operation_id)=36),
 actor_subject TEXT NOT NULL,
 offer_id TEXT NOT NULL CHECK(offer_id IN ('standard-invitation','premium-invitation','signature-invitation')),
 action TEXT NOT NULL CHECK(action IN ('publish','withdraw')),
 private_revision INTEGER CHECK(private_revision BETWEEN 1 AND 9007199254740991),
 expected_public_version INTEGER NOT NULL CHECK(expected_public_version BETWEEN 0 AND 9007199254740990),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0),
 CHECK((action='publish' AND private_revision IS NOT NULL) OR (action='withdraw' AND private_revision IS NULL))
) STRICT;
CREATE TRIGGER local_pricing_public_dispatch_source BEFORE INSERT ON local_pricing_public_dispatch
WHEN (NEW.action='publish' AND NOT EXISTS(SELECT 1 FROM local_pricing_publish_intents i
 WHERE i.operation_id=NEW.operation_id AND i.actor_subject=NEW.actor_subject AND i.offer_id=NEW.offer_id
 AND i.private_revision=NEW.private_revision AND i.expected_public_version=NEW.expected_public_version
 AND i.private_revision=(SELECT MAX(v.revision) FROM operator_native_price_versions v WHERE v.offer_id=i.offer_id)))
 OR (NEW.action='withdraw' AND EXISTS(SELECT 1 FROM local_pricing_publish_intents i WHERE i.operation_id=NEW.operation_id))
 OR EXISTS(SELECT 1 FROM local_pricing_public_dispatch d WHERE d.operation_id=NEW.operation_id)
BEGIN SELECT RAISE(ABORT,'Invalid local public dispatch selection'); END;
CREATE TRIGGER local_pricing_public_dispatch_no_update BEFORE UPDATE ON local_pricing_public_dispatch
BEGIN SELECT RAISE(ABORT,'Immutable local public dispatch selection'); END;
CREATE TRIGGER local_pricing_public_dispatch_no_delete BEFORE DELETE ON local_pricing_public_dispatch
BEGIN SELECT RAISE(ABORT,'Immutable local public dispatch selection'); END;
