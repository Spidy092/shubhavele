-- Source-only private continuity review lane. No public handler, live provider,
-- purchase, subscription, order activation, or delivery grant is created here.
CREATE TABLE site_continuity_authorities (
 id TEXT PRIMARY KEY,
 invitation_id TEXT NOT NULL REFERENCES invitations(id), order_id TEXT NOT NULL REFERENCES payment_orders(id),
 revision_id TEXT NOT NULL REFERENCES revisions(id), owner_id TEXT NOT NULL,
 payer_id TEXT NOT NULL, publisher_id TEXT NOT NULL, workspace_ref TEXT NOT NULL, project_ref TEXT NOT NULL,
 snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
 content_approval_sha256 TEXT NOT NULL CHECK(length(content_approval_sha256)=64 AND content_approval_sha256 NOT GLOB '*[^0-9a-f]*'),
 rights_approval_sha256 TEXT NOT NULL CHECK(length(rights_approval_sha256)=64 AND rights_approval_sha256 NOT GLOB '*[^0-9a-f]*'),
 payer_authority_sha256 TEXT NOT NULL CHECK(length(payer_authority_sha256)=64 AND payer_authority_sha256 NOT GLOB '*[^0-9a-f]*'),
 publisher_authority_sha256 TEXT NOT NULL CHECK(length(publisher_authority_sha256)=64 AND publisher_authority_sha256 NOT GLOB '*[^0-9a-f]*'),
 term_evidence_sha256 TEXT NOT NULL CHECK(length(term_evidence_sha256)=64 AND term_evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
 term_start INTEGER NOT NULL CHECK(typeof(term_start)='integer' AND term_start>0 AND term_start<=253402300799999),
 term_end INTEGER NOT NULL CHECK(typeof(term_end)='integer' AND term_end>term_start AND term_end<=253402300799999),
 activation_deadline INTEGER NOT NULL CHECK(typeof(activation_deadline)='integer' AND activation_deadline>0 AND activation_deadline<=term_end),
 approved_at INTEGER NOT NULL CHECK(typeof(approved_at)='integer' AND approved_at>0 AND approved_at<=253402300799999),
 valid_until INTEGER NOT NULL CHECK(typeof(valid_until)='integer' AND valid_until>approved_at AND valid_until<=253402300799999),
 revoked_at INTEGER CHECK(revoked_at IS NULL OR (typeof(revoked_at)='integer' AND revoked_at>=approved_at))
);
CREATE INDEX site_continuity_scope ON site_continuity_authorities(invitation_id,order_id,publisher_id);
CREATE TRIGGER site_continuity_authority_immutable BEFORE UPDATE OF id,invitation_id,order_id,revision_id,owner_id,payer_id,publisher_id,workspace_ref,project_ref,snapshot_sha256,content_approval_sha256,rights_approval_sha256,payer_authority_sha256,publisher_authority_sha256,term_evidence_sha256,term_start,term_end,activation_deadline,approved_at,valid_until ON site_continuity_authorities
BEGIN SELECT RAISE(ABORT,'Continuity authority is immutable'); END;
CREATE TRIGGER site_continuity_authority_revoke_only BEFORE UPDATE OF revoked_at ON site_continuity_authorities
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_at<OLD.approved_at
BEGIN SELECT RAISE(ABORT,'Continuity authority may only be revoked once'); END;
CREATE TRIGGER site_continuity_authority_keep BEFORE DELETE ON site_continuity_authorities
BEGIN SELECT RAISE(ABORT,'Continuity authority history must be kept'); END;
CREATE TABLE site_continuity_intents (
 id TEXT PRIMARY KEY, authority_id TEXT NOT NULL UNIQUE REFERENCES site_continuity_authorities(id),
 invitation_id TEXT NOT NULL REFERENCES invitations(id), order_id TEXT NOT NULL REFERENCES payment_orders(id), revision_id TEXT NOT NULL REFERENCES revisions(id),
 publisher_id TEXT NOT NULL, request_key TEXT NOT NULL,
 snapshot_sha256 TEXT NOT NULL, term_start INTEGER NOT NULL,term_end INTEGER NOT NULL,activation_deadline INTEGER NOT NULL,
 requested_at INTEGER NOT NULL
);
CREATE INDEX site_continuity_intents_site ON site_continuity_intents(invitation_id);
CREATE TRIGGER site_continuity_intent_immutable BEFORE UPDATE ON site_continuity_intents
BEGIN SELECT RAISE(ABORT,'Continuity intent is immutable'); END;
CREATE TRIGGER site_continuity_intent_keep BEFORE DELETE ON site_continuity_intents
BEGIN SELECT RAISE(ABORT,'Continuity intent history must be kept'); END;
