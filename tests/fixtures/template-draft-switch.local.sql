-- NONSHIPPING disposable template switch history only. Not a deployed
-- migration or production authorization. Existing site/public ID retained.
CREATE TABLE local_template_switch_receipts(
 owner_id TEXT NOT NULL, intent_id TEXT NOT NULL, invitation_id TEXT NOT NULL REFERENCES invitations(id), public_id TEXT NOT NULL,
 source_version INTEGER NOT NULL CHECK(source_version BETWEEN 1 AND 9007199254740990),
 target_version INTEGER NOT NULL CHECK(target_version=source_version+1),
 source_draft TEXT NOT NULL CHECK(json_valid(source_draft) AND json_extract(source_draft,'$.templateId')='naadu'),
 target_draft TEXT NOT NULL CHECK(json_valid(target_draft) AND json_extract(target_draft,'$.templateId')='classic-ivory'
   AND json_extract(target_draft,'$._versions.schema')=1 AND json_extract(target_draft,'$._versions.template')=1
   AND json_extract(target_draft,'$._versions.renderer')=1),
 plan_ref TEXT NOT NULL CHECK(length(plan_ref)=64 AND plan_ref NOT GLOB '*[^0-9a-f]*'),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0),PRIMARY KEY(owner_id,intent_id),UNIQUE(invitation_id,source_version)
) STRICT;
CREATE TRIGGER local_template_switch_exact_source BEFORE INSERT ON local_template_switch_receipts
WHEN NOT EXISTS(SELECT 1 FROM invitations i WHERE i.id=NEW.invitation_id AND i.owner_id=NEW.owner_id AND i.public_id=NEW.public_id
 AND i.template_id='naadu' AND i.draft_version=NEW.source_version AND i.draft=NEW.source_draft
 AND NOT EXISTS(SELECT 1 FROM revisions r WHERE r.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM payment_orders o WHERE o.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM preview_grants g WHERE g.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_jobs j WHERE j.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id))
BEGIN SELECT RAISE(ABORT,'Unpaid switch source changed'); END;
CREATE TRIGGER local_template_switch_no_replace BEFORE INSERT ON local_template_switch_receipts
WHEN EXISTS(SELECT 1 FROM local_template_switch_receipts h WHERE (h.owner_id=NEW.owner_id AND h.intent_id=NEW.intent_id)
 OR (h.invitation_id=NEW.invitation_id AND h.source_version=NEW.source_version))
BEGIN SELECT RAISE(ABORT,'Immutable switch receipt'); END;
CREATE TRIGGER local_template_switch_apply AFTER INSERT ON local_template_switch_receipts
BEGIN
 UPDATE invitations SET template_id='classic-ivory',draft=NEW.target_draft,draft_version=NEW.target_version,updated_at=NEW.recorded_at
 WHERE id=NEW.invitation_id AND owner_id=NEW.owner_id AND public_id=NEW.public_id AND template_id='naadu'
  AND draft_version=NEW.source_version AND draft=NEW.source_draft;
 SELECT RAISE(ABORT,'Unpaid switch CAS failed') WHERE changes()<>1;
END;
CREATE TRIGGER local_template_switch_no_update BEFORE UPDATE ON local_template_switch_receipts
BEGIN SELECT RAISE(ABORT,'Immutable switch receipt'); END;
-- Restoration preserves the original source and the exact target snapshot.
-- First stage only unchanged target; no merge/overwrite of later edits.
CREATE TABLE local_template_switch_restores(
 owner_id TEXT NOT NULL,intent_id TEXT NOT NULL,switch_intent_id TEXT NOT NULL,
 invitation_id TEXT NOT NULL REFERENCES invitations(id),public_id TEXT NOT NULL,
 source_version INTEGER NOT NULL CHECK(source_version BETWEEN 1 AND 9007199254740990),
 target_version INTEGER NOT NULL CHECK(target_version=source_version+1),
 source_draft TEXT NOT NULL CHECK(json_valid(source_draft) AND json_extract(source_draft,'$.templateId')='classic-ivory'),
 target_draft TEXT NOT NULL CHECK(json_valid(target_draft) AND json_extract(target_draft,'$.templateId')='naadu'),
 plan_ref TEXT NOT NULL CHECK(length(plan_ref)=64 AND plan_ref NOT GLOB '*[^0-9a-f]*'),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0),PRIMARY KEY(owner_id,intent_id),UNIQUE(owner_id,switch_intent_id),
 FOREIGN KEY(owner_id,switch_intent_id) REFERENCES local_template_switch_receipts(owner_id,intent_id)
) STRICT;
CREATE TRIGGER local_template_restore_exact_source BEFORE INSERT ON local_template_switch_restores
WHEN NOT EXISTS(SELECT 1 FROM invitations i JOIN local_template_switch_receipts h ON h.owner_id=i.owner_id AND h.invitation_id=i.id AND h.public_id=i.public_id
 WHERE i.id=NEW.invitation_id AND i.owner_id=NEW.owner_id AND i.public_id=NEW.public_id AND i.template_id='classic-ivory'
 AND h.intent_id=NEW.switch_intent_id AND h.target_version=NEW.source_version AND h.target_draft=NEW.source_draft AND h.source_draft=NEW.target_draft
 AND i.draft_version=NEW.source_version AND i.draft=NEW.source_draft
 AND NOT EXISTS(SELECT 1 FROM revisions r WHERE r.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM payment_orders o WHERE o.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM preview_grants g WHERE g.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_jobs j WHERE j.invitation_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id))
BEGIN SELECT RAISE(ABORT,'Unpaid restore source changed'); END;
CREATE TRIGGER local_template_restore_no_replace BEFORE INSERT ON local_template_switch_restores
WHEN EXISTS(SELECT 1 FROM local_template_switch_restores r WHERE r.owner_id=NEW.owner_id
 AND (r.intent_id=NEW.intent_id OR r.switch_intent_id=NEW.switch_intent_id))
BEGIN SELECT RAISE(ABORT,'Immutable switch restoration'); END;
CREATE TRIGGER local_template_restore_apply AFTER INSERT ON local_template_switch_restores
BEGIN
 UPDATE invitations SET template_id='naadu',draft=NEW.target_draft,draft_version=NEW.target_version,updated_at=NEW.recorded_at
 WHERE id=NEW.invitation_id AND owner_id=NEW.owner_id AND public_id=NEW.public_id AND template_id='classic-ivory'
  AND draft_version=NEW.source_version AND draft=NEW.source_draft;
 SELECT RAISE(ABORT,'Unpaid restore CAS failed') WHERE changes()<>1;
END;
CREATE TRIGGER local_template_restore_no_update BEFORE UPDATE ON local_template_switch_restores
BEGIN SELECT RAISE(ABORT,'Immutable switch restoration'); END;
-- Fixture history is append-only for its lifetime; actual retention/erasure
-- policy and ordered deletion are separate. No live migration or activation.
CREATE TRIGGER local_template_switch_no_delete BEFORE DELETE ON local_template_switch_receipts
BEGIN SELECT RAISE(ABORT,'Immutable local switch receipt'); END;
CREATE TRIGGER local_template_restore_no_delete BEFORE DELETE ON local_template_switch_restores
BEGIN SELECT RAISE(ABORT,'Immutable local switch restoration'); END;
