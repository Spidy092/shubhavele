-- Review-only engineering-local receipt proposal. No deployment or retention
-- decision. References are historical IDs, not granted access or custody; no
-- FK prevents a later authorized data-retention workflow from deleting drafts.
-- Receipt and new invitation must be created together by one native D1 batch.
-- @statement
CREATE TABLE invitation_design_copy_receipts (
 owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
 copy_intent_id TEXT NOT NULL CHECK(length(copy_intent_id)=36),
 source_invitation_id TEXT NOT NULL CHECK(length(source_invitation_id)=36),
 source_version INTEGER NOT NULL CHECK(typeof(source_version)='integer' AND source_version BETWEEN 1 AND 9007199254740991),
 source_template_id TEXT NOT NULL CHECK(source_template_id='naadu'),
 target_template_id TEXT NOT NULL CHECK(target_template_id='classic-ivory'),
 plan_ref TEXT NOT NULL CHECK(length(plan_ref)=64 AND plan_ref NOT GLOB '*[^0-9a-f]*'),
 created_invitation_id TEXT NOT NULL UNIQUE CHECK(length(created_invitation_id)=36 AND created_invitation_id<>source_invitation_id),
 created_version INTEGER NOT NULL CHECK(created_version=1),
 created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at>0),
 PRIMARY KEY(owner_id,copy_intent_id)
);
-- @statement
CREATE TRIGGER invitation_design_copy_receipts_no_update BEFORE UPDATE ON invitation_design_copy_receipts
BEGIN SELECT RAISE(ABORT,'design copy receipt is immutable'); END;
-- @statement
CREATE TRIGGER invitation_design_copy_receipts_no_replace BEFORE INSERT ON invitation_design_copy_receipts
WHEN EXISTS(SELECT 1 FROM invitation_design_copy_receipts r WHERE (r.owner_id=NEW.owner_id AND r.copy_intent_id=NEW.copy_intent_id) OR r.created_invitation_id=NEW.created_invitation_id)
BEGIN SELECT RAISE(ABORT,'design copy receipt already exists'); END;
