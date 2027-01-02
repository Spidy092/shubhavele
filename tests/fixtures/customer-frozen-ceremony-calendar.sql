-- NONSHIPPING isolated local fixture only; not an application migration.
CREATE TABLE local_frozen_ceremony_calendars (
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 revision_id TEXT NOT NULL REFERENCES revisions(id),
 owner_id TEXT NOT NULL REFERENCES user(id),
 draft_version INTEGER NOT NULL CHECK(draft_version>0),
 snapshot_digest TEXT NOT NULL CHECK(length(snapshot_digest)=64 AND snapshot_digest NOT GLOB '*[^0-9a-f]*'),
 command_digest TEXT NOT NULL CHECK(length(command_digest)=64 AND command_digest NOT GLOB '*[^0-9a-f]*'),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 payload_digest TEXT NOT NULL CHECK(length(payload_digest)=64 AND payload_digest NOT GLOB '*[^0-9a-f]*'),
 recorded_at INTEGER NOT NULL CHECK(recorded_at>0),
 PRIMARY KEY(invitation_id,revision_id)
);
CREATE TRIGGER local_frozen_ceremony_calendars_no_update
 BEFORE UPDATE ON local_frozen_ceremony_calendars
 BEGIN
 SELECT RAISE(ABORT,'immutable local calendar receipt');
 END;
CREATE TRIGGER local_frozen_ceremony_calendars_no_delete
 BEFORE DELETE ON local_frozen_ceremony_calendars
 BEGIN
 SELECT RAISE(ABORT,'immutable local calendar receipt');
 END;
CREATE TRIGGER local_frozen_ceremony_calendars_no_replace
 BEFORE INSERT ON local_frozen_ceremony_calendars
 WHEN EXISTS(SELECT 1 FROM local_frozen_ceremony_calendars
  WHERE invitation_id=NEW.invitation_id AND revision_id=NEW.revision_id)
 BEGIN
 SELECT RAISE(IGNORE);
 END;
