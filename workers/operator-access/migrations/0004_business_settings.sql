-- Dedicated operator-access D1 ONLY. Never apply to application or Studio D1.
-- Numbered 0004 to avoid colliding with PR #24's 0003_private_pricing.sql.
-- No default operators, commercial prices, retention durations, or trial limits are seeded.
PRAGMA foreign_keys = ON;

CREATE TABLE operator_settings_scopes (
  subject TEXT NOT NULL REFERENCES operator_subjects(subject),
  action TEXT NOT NULL CHECK (action IN ('settings.read', 'settings.edit')),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL CHECK (granted_at > 0),
  revoked_at INTEGER,
  PRIMARY KEY (subject, action)
);

CREATE TRIGGER operator_settings_scope_reactivation
BEFORE UPDATE ON operator_settings_scopes
WHEN OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL AND NEW.granted_at <= OLD.revoked_at
BEGIN SELECT RAISE(ABORT, 'Settings scope requires a fresh grant'); END;

CREATE TRIGGER operator_settings_subject_deactivated
AFTER UPDATE OF active, revoked_at ON operator_subjects
WHEN NEW.active = 0 OR NEW.revoked_at IS NOT NULL
BEGIN
  UPDATE operator_settings_scopes
  SET revoked_at = COALESCE(revoked_at, NEW.revoked_at, unixepoch() * 1000)
  WHERE subject = NEW.subject;
END;

CREATE TABLE operator_business_settings_versions (
  setting_key TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  actor_subject TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 120),
  operation TEXT UNIQUE,
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY (setting_key, revision)
);

-- Seed only explicit owner-approved baselines (25 December 2026); unapproved numeric values remain null.
INSERT INTO operator_business_settings_versions (setting_key, revision, value_json, actor_subject, reason, operation, recorded_at) VALUES
  ('languages.launch', 1, '["en","kn","hi"]', 'owner-2026-12-25', 'owner-decision-D03', NULL, 1766620800000),
  ('languages.additional', 1, '[]', 'owner-2026-12-25', 'owner-decision-D03', NULL, 1766620800000),
  ('hosting.default_duration_days', 1, 'null', 'owner-2026-12-25', 'owner-decision-D05-unset', NULL, 1766620800000),
  ('hosting.grace_days', 1, '15', 'owner-2026-12-25', 'owner-decision-D05', NULL, 1766620800000),
  ('hosting.reminder_offsets_days', 1, '[]', 'owner-2026-12-25', 'owner-decision-D05-unset', NULL, 1766620800000),
  ('domains.custom_enabled', 1, 'false', 'owner-2026-12-25', 'owner-decision-D06-default-off', NULL, 1766620800000),
  ('rsvp.default_enabled', 1, 'false', 'owner-2026-12-25', 'owner-decision-D07-default-off', NULL, 1766620800000),
  ('previews.shared_limit', 1, '3', 'owner-2026-12-25', 'owner-decision-D17', NULL, 1766620800000),
  ('studio.default_seat_limit', 1, 'null', 'owner-2026-12-25', 'owner-decision-D17-unset', NULL, 1766620800000),
  ('studio.trial_enabled', 1, 'false', 'owner-2026-12-25', 'owner-decision-D19-default-off', NULL, 1766620800000),
  ('studio.trial_duration_days', 1, 'null', 'owner-2026-12-25', 'owner-decision-D19-unset', NULL, 1766620800000),
  ('studio.trial_storage_bytes', 1, 'null', 'owner-2026-12-25', 'owner-decision-D19-unset', NULL, 1766620800000),
  ('studio.trial_seat_limit', 1, 'null', 'owner-2026-12-25', 'owner-decision-D19-configurable', NULL, 1766620800000),
  ('studio.trial_project_limit', 1, 'null', 'owner-2026-12-25', 'owner-decision-D19-configurable', NULL, 1766620800000),
  ('studio.trial_photo_limit', 1, 'null', 'owner-2026-12-25', 'owner-decision-D19-configurable', NULL, 1766620800000),
  ('retention.invitation_days', 1, 'null', 'owner-2026-12-25', 'owner-decision-D10-unset', NULL, 1766620800000),
  ('retention.studio_proof_days', 1, 'null', 'owner-2026-12-25', 'owner-decision-D10-unset', NULL, 1766620800000),
  ('retention.live_event_days', 1, 'null', 'owner-2026-12-25', 'owner-decision-D10-unset', NULL, 1766620800000),
  ('retention.support_case_days', 1, 'null', 'owner-2026-12-25', 'owner-decision-D10-unset', NULL, 1766620800000),
  ('biometrics.enabled', 1, 'false', 'owner-2026-12-25', 'owner-decision-D21-hold', NULL, 1766620800000),
  ('billing.auto_overage_enabled', 1, 'false', 'owner-2026-12-25', 'owner-decision-D22-no-auto-overage', NULL, 1766620800000);

CREATE TRIGGER operator_settings_revision_fence
BEFORE INSERT ON operator_business_settings_versions
WHEN NEW.revision = 1 OR NOT EXISTS (
  SELECT 1 FROM operator_business_settings_versions v
  WHERE v.setting_key = NEW.setting_key
    AND v.revision = NEW.revision - 1
    AND v.revision = (SELECT MAX(w.revision) FROM operator_business_settings_versions w WHERE w.setting_key = v.setting_key)
)
BEGIN SELECT RAISE(ABORT, 'Invalid business setting revision successor'); END;

CREATE TRIGGER operator_settings_hard_locks
BEFORE INSERT ON operator_business_settings_versions
WHEN (NEW.setting_key = 'biometrics.enabled' AND NEW.value_json <> 'false')
  OR (NEW.setting_key = 'billing.auto_overage_enabled' AND NEW.value_json <> 'false')
  OR (NEW.setting_key = 'rsvp.default_enabled' AND NEW.value_json <> 'false')
  OR (NEW.setting_key = 'previews.shared_limit' AND NEW.value_json <> '3')
BEGIN SELECT RAISE(ABORT, 'Setting is locked by owner decision'); END;

CREATE TRIGGER operator_settings_audit
AFTER INSERT ON operator_business_settings_versions
BEGIN
  INSERT INTO operator_audit_log (event_type, actor_subject, target_subject, action, reason, recorded_at)
  VALUES ('authorize_allow', NEW.actor_subject, NEW.actor_subject, 'dashboard.read',
          substr('setting_rev:' || NEW.setting_key || ':' || NEW.revision || ':' || NEW.reason, 1, 120),
          NEW.recorded_at);
END;

CREATE TRIGGER operator_settings_no_update BEFORE UPDATE ON operator_business_settings_versions
BEGIN SELECT RAISE(ABORT, 'Business setting revisions are immutable'); END;

CREATE TRIGGER operator_settings_no_delete BEFORE DELETE ON operator_business_settings_versions
BEGIN SELECT RAISE(ABORT, 'Business setting revisions are immutable'); END;
