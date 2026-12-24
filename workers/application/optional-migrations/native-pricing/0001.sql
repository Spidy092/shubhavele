-- Optional APPLICATION D1 ONLY after operator-native-totp/0001.sql. Private draft versions, not a customer price, quota or entitlement ledger.
CREATE TABLE operator_native_pricing_scopes (
 subject TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('pricing.read','pricing.edit')),
 granted_by TEXT NOT NULL,
 granted_at INTEGER NOT NULL CHECK(granted_at>0),
 revoked_at INTEGER,
 PRIMARY KEY(subject,action)
) STRICT;
CREATE TRIGGER operator_native_pricing_scope_changes BEFORE UPDATE ON operator_native_pricing_scopes
WHEN NEW.subject<>OLD.subject OR NEW.action<>OLD.action
 OR NEW.granted_at<OLD.granted_at
 OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL AND NEW.granted_at<=OLD.revoked_at)
BEGIN SELECT RAISE(ABORT,'Pricing scope chronology'); END;
CREATE TRIGGER operator_native_pricing_scope_no_delete BEFORE DELETE ON operator_native_pricing_scopes
BEGIN SELECT RAISE(ABORT,'Revoke the pricing scope'); END;
CREATE TRIGGER operator_native_pricing_subject_disabled AFTER UPDATE OF active ON operator_native_subject
WHEN NEW.active=0
BEGIN
 UPDATE operator_native_pricing_scopes SET revoked_at=COALESCE(revoked_at,CAST(unixepoch('subsec')*1000 AS INTEGER))
 WHERE subject=NEW.user_id;
END;
CREATE TRIGGER operator_native_pricing_subject_removed BEFORE DELETE ON operator_native_subject
BEGIN
 UPDATE operator_native_pricing_scopes SET revoked_at=COALESCE(revoked_at,CAST(unixepoch('subsec')*1000 AS INTEGER))
 WHERE subject=OLD.user_id;
END;

CREATE TABLE operator_native_pricing_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 event_type TEXT NOT NULL CHECK(event_type='authorize_allow'),
 actor_subject TEXT NOT NULL,
 target_subject TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('pricing.read','pricing.edit')),
 reason TEXT NOT NULL,
 recorded_at INTEGER NOT NULL
) STRICT;
CREATE TRIGGER operator_native_pricing_audit_no_update BEFORE UPDATE ON operator_native_pricing_audit
BEGIN SELECT RAISE(ABORT,'Pricing audit is immutable'); END;
CREATE TRIGGER operator_native_pricing_audit_no_delete BEFORE DELETE ON operator_native_pricing_audit
BEGIN SELECT RAISE(ABORT,'Pricing audit is immutable'); END;

CREATE TABLE operator_native_price_versions (
 offer_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
 label TEXT NOT NULL,
 family TEXT NOT NULL CHECK(family IN ('invitation','studio','event-media')),
 billing_basis TEXT NOT NULL CHECK(billing_basis IN ('one-time','monthly','per-event','trial')),
 amount_paisa INTEGER NOT NULL CHECK(amount_paisa BETWEEN 0 AND 9007199254740991),
 storage_bytes INTEGER CHECK(storage_bytes BETWEEN 1 AND 9007199254740991),
 photo_count INTEGER CHECK(photo_count BETWEEN 1 AND 9007199254740991),
 trial_days INTEGER CHECK(trial_days BETWEEN 1 AND 9007199254740991),
 actor_subject TEXT,
 reason TEXT NOT NULL CHECK(reason IN ('owner-approved-2026-12-24','market-review','owner-adjustment','correction')),
 operation TEXT UNIQUE,
 recorded_at INTEGER,
 PRIMARY KEY(offer_id,revision),
 CHECK((billing_basis='trial' AND family='studio' AND amount_paisa=0 AND storage_bytes IS NOT NULL AND photo_count IS NOT NULL AND trial_days IS NOT NULL)
 OR (billing_basis<>'trial' AND amount_paisa>0 AND trial_days IS NULL)),
 CHECK((revision=1 AND reason='owner-approved-2026-12-24' AND actor_subject IS NULL AND operation IS NULL AND recorded_at IS NULL)
 OR (revision>1 AND reason<>'owner-approved-2026-12-24' AND actor_subject IS NOT NULL AND operation IS NOT NULL AND recorded_at IS NOT NULL))
) STRICT;

-- Unknown caps are NULL (unapproved), not unlimited. They remain so until a separate terms approval workflow exists.
-- Seed the reviewed manifest once; never replace or overwrite a previous draft.
INSERT INTO operator_native_price_versions (offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,reason)
VALUES
 ('printable-invitation',1,'Printable invitation','invitation','one-time',19900,NULL,NULL,NULL,'owner-approved-2026-12-24'),
 ('animated-save-the-date',1,'Animated Save the Date','invitation','one-time',29900,NULL,NULL,NULL,'owner-approved-2026-12-24'),
 ('standard-invitation',1,'Standard animated invitation','invitation','one-time',79900,NULL,NULL,NULL,'owner-approved-2026-12-24'),
 ('premium-invitation',1,'Premium animated invitation','invitation','one-time',129900,NULL,NULL,NULL,'owner-approved-2026-12-24'),
 ('signature-invitation',1,'Signature cinematic invitation','invitation','one-time',169900,NULL,NULL,NULL,'owner-approved-2026-12-24'),
 ('studio-trial',1,'Studio trial','studio','trial',0,1000000000,100,7,'owner-approved-2026-12-24'),
 ('studio-starter',1,'Studio Starter','studio','monthly',49900,50000000000,NULL,NULL,'owner-approved-2026-12-24'),
 ('studio-pro',1,'Studio Pro','studio','monthly',99900,100000000000,NULL,NULL,'owner-approved-2026-12-24'),
 ('studio-business',1,'Studio Business','studio','monthly',149900,250000000000,NULL,NULL,'owner-approved-2026-12-24'),
 ('event-photos-2000',1,'Event photos · 2,000','event-media','per-event',44900,NULL,2000,NULL,'owner-approved-2026-12-24'),
 ('event-photos-5000',1,'Event photos · 5,000','event-media','per-event',79900,NULL,5000,NULL,'owner-approved-2026-12-24'),
 ('event-photos-10000',1,'Event photos · 10,000','event-media','per-event',149900,NULL,10000,NULL,'owner-approved-2026-12-24');

CREATE TRIGGER operator_native_price_revision_fence BEFORE INSERT ON operator_native_price_versions
WHEN NEW.revision=1 OR NOT EXISTS (
 SELECT 1 FROM operator_native_price_versions v
 WHERE v.offer_id=NEW.offer_id AND v.revision=NEW.revision-1
 AND v.revision=(SELECT MAX(w.revision) FROM operator_native_price_versions w WHERE w.offer_id=v.offer_id)
 AND NEW.label=v.label AND NEW.family=v.family AND NEW.billing_basis=v.billing_basis
 AND (NEW.storage_bytes IS NULL)=(v.storage_bytes IS NULL)
 AND (NEW.photo_count IS NULL)=(v.photo_count IS NULL)
 AND (NEW.trial_days IS NULL)=(v.trial_days IS NULL)
)
BEGIN SELECT RAISE(ABORT,'Invalid price draft successor'); END;
CREATE TRIGGER operator_native_price_revision_audit AFTER INSERT ON operator_native_price_versions
BEGIN
 INSERT INTO operator_native_pricing_audit(event_type,actor_subject,target_subject,action,reason,recorded_at)
 VALUES('authorize_allow',NEW.actor_subject,NEW.actor_subject,'pricing.edit','draft_revision:'||NEW.offer_id||':'||NEW.revision||':'||NEW.reason,NEW.recorded_at);
END;
CREATE TRIGGER operator_native_price_no_update BEFORE UPDATE ON operator_native_price_versions
BEGIN SELECT RAISE(ABORT,'Offer revisions are immutable'); END;
CREATE TRIGGER operator_native_price_no_delete BEFORE DELETE ON operator_native_price_versions
BEGIN SELECT RAISE(ABORT,'Offer revisions are immutable'); END;
