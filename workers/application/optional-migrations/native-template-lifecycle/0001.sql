-- Optional APPLICATION D1; requires native TOTP schema. No rows are seeded.
-- This ledger records review and release/retirement REQUESTS, never publication.
CREATE TABLE native_template_candidates (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id) BETWEEN 1 AND 128 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
 template_id TEXT NOT NULL CHECK(length(template_id) BETWEEN 1 AND 128 AND template_id NOT GLOB '*[^A-Za-z0-9_-]*'),
 template_version INTEGER NOT NULL CHECK(template_version>0),
 schema_version INTEGER NOT NULL CHECK(schema_version>0),
 renderer_version INTEGER NOT NULL CHECK(renderer_version>0),
 source_commit TEXT NOT NULL CHECK(length(source_commit)=40 AND source_commit NOT GLOB '*[^0-9a-f]*'),
 manifest_sha256 TEXT NOT NULL CHECK(length(manifest_sha256)=64 AND manifest_sha256 NOT GLOB '*[^0-9a-f]*'),
 evidence_ref TEXT NOT NULL CHECK(length(evidence_ref) BETWEEN 1 AND 128 AND evidence_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
 intent TEXT NOT NULL CHECK(intent IN ('release','retirement')),
 recorded_ms INTEGER NOT NULL CHECK(recorded_ms>0)
);
CREATE TABLE native_template_candidate_grants (
 id TEXT PRIMARY KEY NOT NULL,
 candidate_id TEXT NOT NULL REFERENCES native_template_candidates(id),
 subject TEXT NOT NULL REFERENCES operator_native_subject(user_id),
 action TEXT NOT NULL CHECK(action IN ('template.read','template.review.request','template.review','template.release.request','template.retirement.request')),
 epoch INTEGER NOT NULL CHECK(epoch>0),
 granted_by TEXT NOT NULL,
 authority_ref TEXT NOT NULL CHECK(length(authority_ref) BETWEEN 1 AND 128 AND authority_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
 issued_ms INTEGER NOT NULL CHECK(issued_ms>0),
 expires_ms INTEGER NOT NULL CHECK(expires_ms>issued_ms),
 revoked_ms INTEGER CHECK(revoked_ms IS NULL OR revoked_ms>=issued_ms)
);
CREATE INDEX native_template_grant_lookup ON native_template_candidate_grants(candidate_id,subject,action,epoch,expires_ms,revoked_ms);
CREATE TABLE native_template_events (
 id TEXT PRIMARY KEY NOT NULL,
 candidate_id TEXT NOT NULL REFERENCES native_template_candidates(id),
 grant_id TEXT NOT NULL REFERENCES native_template_candidate_grants(id),
 actor_subject TEXT NOT NULL,
 authority_ref TEXT NOT NULL,
 template_id TEXT NOT NULL,
 template_version INTEGER NOT NULL,
 schema_version INTEGER NOT NULL,
 renderer_version INTEGER NOT NULL,
 intent TEXT NOT NULL,
 source_commit TEXT NOT NULL,
 manifest_sha256 TEXT NOT NULL,
 evidence_ref TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('template.read','template.review.request','template.review','template.release.request','template.retirement.request')),
 reason_code TEXT NOT NULL,
 previous_state TEXT NOT NULL CHECK(previous_state IN ('draft','submitted','reviewed','rejected','release-requested','retirement-requested')),
 result_state TEXT NOT NULL CHECK(result_state IN ('draft','submitted','reviewed','rejected','release-requested','retirement-requested')),
 previous_revision INTEGER NOT NULL CHECK(previous_revision>=0),
 result_revision INTEGER NOT NULL CHECK(result_revision>=0),
 effective_ms INTEGER NOT NULL CHECK(effective_ms>0),
 CHECK((action='template.read' AND result_revision=previous_revision AND result_state=previous_state) OR
       (action<>'template.read' AND result_revision=previous_revision+1 AND result_state<>previous_state))
);
CREATE UNIQUE INDEX native_template_version_advance ON native_template_events(candidate_id,result_revision) WHERE action<>'template.read';
CREATE INDEX native_template_event_lookup ON native_template_events(candidate_id,action,result_revision DESC);
CREATE TRIGGER native_template_candidate_no_update BEFORE UPDATE ON native_template_candidates
BEGIN SELECT RAISE(ABORT,'Template candidate is immutable'); END;
CREATE TRIGGER native_template_candidate_no_delete BEFORE DELETE ON native_template_candidates
BEGIN SELECT RAISE(ABORT,'Template candidate is immutable'); END;
CREATE TRIGGER native_template_event_no_update BEFORE UPDATE ON native_template_events
BEGIN SELECT RAISE(ABORT,'Template review audit is immutable'); END;
CREATE TRIGGER native_template_event_no_delete BEFORE DELETE ON native_template_events
BEGIN SELECT RAISE(ABORT,'Template review audit is immutable'); END;
CREATE TRIGGER native_template_grant_no_update BEFORE UPDATE ON native_template_candidate_grants
WHEN OLD.revoked_ms IS NOT NULL OR NEW.revoked_ms IS NULL OR OLD.id<>NEW.id OR OLD.candidate_id<>NEW.candidate_id OR
 OLD.subject<>NEW.subject OR OLD.action<>NEW.action OR OLD.epoch<>NEW.epoch OR OLD.granted_by<>NEW.granted_by OR
 OLD.authority_ref<>NEW.authority_ref OR OLD.issued_ms<>NEW.issued_ms OR OLD.expires_ms<>NEW.expires_ms
BEGIN SELECT RAISE(ABORT,'Template grant may only be revoked'); END;
CREATE TRIGGER native_template_grant_no_delete BEFORE DELETE ON native_template_candidate_grants
BEGIN SELECT RAISE(ABORT,'Template grant may not be deleted'); END;
