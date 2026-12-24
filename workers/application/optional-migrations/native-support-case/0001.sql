-- Optional APPLICATION D1 only; requires optional native TOTP schema first.
-- No cases, grants, or operator account are seeded. Never apply automatically.
CREATE TABLE native_support_cases (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id) BETWEEN 1 AND 128 AND id NOT GLOB '*[^A-Za-z0-9_-]*'),
  category TEXT NOT NULL CHECK(category IN ('orders','publishing','access','refund','abuse','studio-dispute','wrong-match','removal')),
  target_ref TEXT NOT NULL CHECK(length(target_ref) BETWEEN 1 AND 128 AND target_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
  accountable_studio_ref TEXT CHECK(accountable_studio_ref IS NULL OR (length(accountable_studio_ref) BETWEEN 1 AND 128 AND accountable_studio_ref NOT GLOB '*[^A-Za-z0-9_-]*')),
  authority_ref TEXT NOT NULL CHECK(length(authority_ref) BETWEEN 1 AND 128 AND authority_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
  opened_ms INTEGER NOT NULL CHECK(opened_ms>0),
  CHECK(category NOT IN ('studio-dispute','wrong-match','removal') OR accountable_studio_ref IS NOT NULL)
);
CREATE TABLE native_support_case_grants (
  id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL REFERENCES native_support_cases(id),
  subject TEXT NOT NULL REFERENCES operator_native_subject(user_id),
  action TEXT NOT NULL CHECK(action IN ('case.read','case.transition')),
  epoch INTEGER NOT NULL CHECK(epoch>0),
  granted_by TEXT NOT NULL,
  authority_ref TEXT NOT NULL CHECK(length(authority_ref) BETWEEN 1 AND 128 AND authority_ref NOT GLOB '*[^A-Za-z0-9_-]*'),
  issued_ms INTEGER NOT NULL CHECK(issued_ms>0),
  expires_ms INTEGER NOT NULL CHECK(expires_ms>issued_ms),
  revoked_ms INTEGER CHECK(revoked_ms IS NULL OR revoked_ms>=issued_ms)
);
CREATE INDEX native_support_case_grants_lookup ON native_support_case_grants(case_id,subject,action,epoch,expires_ms,revoked_ms);
CREATE TABLE native_support_case_events (
  id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL REFERENCES native_support_cases(id),
  grant_id TEXT NOT NULL REFERENCES native_support_case_grants(id),
  actor_subject TEXT NOT NULL,
  authority_ref TEXT NOT NULL,
  case_authority_ref TEXT NOT NULL,
  category TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  accountable_studio_ref TEXT,
  action TEXT NOT NULL CHECK(action IN ('case.read','case.transition')),
  reason_code TEXT NOT NULL,
  previous_state TEXT NOT NULL CHECK(previous_state IN ('open','review','escalated','closed')),
  result_state TEXT NOT NULL CHECK(result_state IN ('open','review','escalated','closed')),
  previous_revision INTEGER NOT NULL CHECK(previous_revision>=0),
  result_revision INTEGER NOT NULL CHECK(result_revision>=0),
  effective_ms INTEGER NOT NULL CHECK(effective_ms>0),
  CHECK((action='case.read' AND result_revision=previous_revision AND result_state=previous_state) OR
        (action='case.transition' AND result_revision=previous_revision+1 AND result_state<>previous_state))
);
CREATE UNIQUE INDEX native_support_case_version ON native_support_case_events(case_id,result_revision) WHERE action='case.transition';
CREATE INDEX native_support_case_events_lookup ON native_support_case_events(case_id,action,result_revision DESC);
CREATE TRIGGER native_support_case_no_update BEFORE UPDATE ON native_support_cases
BEGIN SELECT RAISE(ABORT,'Support case identity is immutable'); END;
CREATE TRIGGER native_support_case_no_delete BEFORE DELETE ON native_support_cases
BEGIN SELECT RAISE(ABORT,'Support case identity is immutable'); END;
CREATE TRIGGER native_support_event_no_update BEFORE UPDATE ON native_support_case_events
BEGIN SELECT RAISE(ABORT,'Support case audit is immutable'); END;
CREATE TRIGGER native_support_event_no_delete BEFORE DELETE ON native_support_case_events
BEGIN SELECT RAISE(ABORT,'Support case audit is immutable'); END;
-- Grants can only be retired, never reactivated/edited; another grant requires a new ID and fresh native proof.
CREATE TRIGGER native_support_grant_no_rewrite BEFORE UPDATE ON native_support_case_grants
WHEN OLD.revoked_ms IS NOT NULL OR NEW.revoked_ms IS NULL OR
 OLD.id<>NEW.id OR OLD.case_id<>NEW.case_id OR OLD.subject<>NEW.subject OR OLD.action<>NEW.action OR OLD.epoch<>NEW.epoch OR
 OLD.granted_by<>NEW.granted_by OR OLD.authority_ref<>NEW.authority_ref OR OLD.issued_ms<>NEW.issued_ms OR OLD.expires_ms<>NEW.expires_ms
BEGIN SELECT RAISE(ABORT,'Support case grant cannot be rewritten'); END;
CREATE TRIGGER native_support_grant_no_delete BEFORE DELETE ON native_support_case_grants
BEGIN SELECT RAISE(ABORT,'Support case grant cannot be deleted'); END;
