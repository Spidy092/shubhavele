-- Disposable local D1 only. Requires existing private native pricing and local Publish intent fixture migrations.
-- Each row itself is an immutable decision and an outbox event, NOT public delivery.
CREATE TABLE local_pricing_atomic_decisions (
 operation_id TEXT PRIMARY KEY CHECK(length(operation_id)=36 AND substr(operation_id,9,1)='-' AND substr(operation_id,14,1)='-'
 AND substr(operation_id,19,1)='-' AND substr(operation_id,24,1)='-' AND substr(operation_id,15,1)='4'
 AND substr(operation_id,20,1) IN ('8','9','a','b') AND length(replace(operation_id,'-',''))=32
 AND replace(operation_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 actor_subject TEXT NOT NULL,
 offer_id TEXT NOT NULL CHECK(offer_id IN ('standard-invitation','premium-invitation','signature-invitation')),
 action TEXT NOT NULL CHECK(action IN ('publish','withdraw')),
 private_revision INTEGER CHECK(private_revision BETWEEN 1 AND 9007199254740991),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 9007199254740991),
 currency TEXT,
 selling_amount_paisa INTEGER,
 reference_amount_paisa INTEGER,
 hosting_calendar_months INTEGER,
 hosting_start_basis TEXT,
 advertised_total_tax_inclusive INTEGER,
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0),
 UNIQUE(offer_id,version),
 CHECK((action='publish' AND private_revision IS NOT NULL AND currency IS 'INR'
 AND selling_amount_paisa IS NOT NULL AND selling_amount_paisa BETWEEN 1 AND 9007199254740991
 AND (reference_amount_paisa IS NULL OR (reference_amount_paisa BETWEEN 1 AND 9007199254740991 AND reference_amount_paisa>selling_amount_paisa))
 AND hosting_calendar_months IS 12 AND hosting_start_basis IS 'first-successful-publication' AND advertised_total_tax_inclusive IS 1)
 OR (action='withdraw' AND private_revision IS NULL AND currency IS NULL AND selling_amount_paisa IS NULL
 AND reference_amount_paisa IS NULL AND hosting_calendar_months IS NULL AND hosting_start_basis IS NULL AND advertised_total_tax_inclusive IS NULL))
) STRICT;
CREATE TRIGGER local_pricing_atomic_successor BEFORE INSERT ON local_pricing_atomic_decisions
WHEN NEW.version<>1+COALESCE((SELECT MAX(d.version) FROM local_pricing_atomic_decisions d WHERE d.offer_id=NEW.offer_id),0)
 OR EXISTS(SELECT 1 FROM local_pricing_atomic_decisions d WHERE d.operation_id=NEW.operation_id)
 OR (NEW.action='withdraw' AND NOT EXISTS(SELECT 1 FROM local_pricing_atomic_decisions d WHERE d.offer_id=NEW.offer_id AND d.version=NEW.version-1 AND d.action='publish'))
 OR (NEW.action='withdraw' AND EXISTS(SELECT 1 FROM local_pricing_publish_intents i WHERE i.operation_id=NEW.operation_id))
 OR (NEW.action='publish' AND NOT EXISTS(SELECT 1 FROM local_pricing_publish_intents i
 WHERE i.operation_id=NEW.operation_id AND i.actor_subject=NEW.actor_subject AND i.offer_id=NEW.offer_id
 AND i.private_revision=NEW.private_revision AND i.expected_public_version=NEW.version-1
 AND i.private_revision=(SELECT MAX(v.revision) FROM operator_native_price_versions v WHERE v.offer_id=i.offer_id)
 AND i.selling_amount_paisa=NEW.selling_amount_paisa
 AND (CASE WHEN i.reference_amount_paisa=i.selling_amount_paisa THEN NULL ELSE i.reference_amount_paisa END) IS NEW.reference_amount_paisa))
BEGIN SELECT RAISE(ABORT,'Invalid local atomic pricing successor'); END;
CREATE TRIGGER local_pricing_atomic_no_update BEFORE UPDATE ON local_pricing_atomic_decisions
BEGIN SELECT RAISE(ABORT,'Immutable local atomic pricing decision'); END;
CREATE TRIGGER local_pricing_atomic_no_delete BEFORE DELETE ON local_pricing_atomic_decisions
BEGIN SELECT RAISE(ABORT,'Immutable local atomic pricing decision'); END;
