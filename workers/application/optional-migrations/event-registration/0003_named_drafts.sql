-- Review-only private named disabled organizer draft identities. No active offer,
-- customer admission, guest association, merchant, payment or seller rights.
-- @statement
CREATE TABLE event_registration_named_ids (
 registration_id TEXT PRIMARY KEY NOT NULL CHECK(length(registration_id)=36),
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
 create_intent_id TEXT NOT NULL CHECK(length(create_intent_id)=36),
 initial_name TEXT NOT NULL CHECK(length(initial_name)>0),
 config_ref TEXT NOT NULL CHECK(length(config_ref)=64 AND config_ref NOT GLOB '*[^0-9a-f]*'),
 created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at>0),
 UNIQUE(invitation_id,owner_id,create_intent_id)
);
-- @statement
CREATE TABLE event_registration_name_versions (
 registration_id TEXT NOT NULL REFERENCES event_registration_named_ids(registration_id),
 version INTEGER NOT NULL CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991),
 name TEXT NOT NULL CHECK(length(name)>0),
 config_ref TEXT NOT NULL CHECK(length(config_ref)=64 AND config_ref NOT GLOB '*[^0-9a-f]*'),
 recorded_at INTEGER NOT NULL CHECK(typeof(recorded_at)='integer' AND recorded_at>0),
 PRIMARY KEY(registration_id,version)
);
-- @statement
CREATE TRIGGER event_registration_named_ids_no_update BEFORE UPDATE ON event_registration_named_ids
BEGIN SELECT RAISE(ABORT,'immutable registration identity'); END;
-- @statement
CREATE TRIGGER event_registration_named_ids_no_replace BEFORE INSERT ON event_registration_named_ids
WHEN EXISTS(SELECT 1 FROM event_registration_named_ids n WHERE n.registration_id=NEW.registration_id OR (n.invitation_id=NEW.invitation_id AND n.owner_id=NEW.owner_id AND n.create_intent_id=NEW.create_intent_id))
BEGIN SELECT RAISE(ABORT,'immutable registration identity'); END;
-- @statement
CREATE TRIGGER event_registration_names_no_update BEFORE UPDATE ON event_registration_name_versions
BEGIN SELECT RAISE(ABORT,'immutable registration name version'); END;
-- @statement
CREATE TRIGGER event_registration_names_revision BEFORE INSERT ON event_registration_name_versions
WHEN NEW.version<>COALESCE((SELECT max(v.version) FROM event_registration_name_versions v WHERE v.registration_id=NEW.registration_id),0)+1
BEGIN SELECT RAISE(ABORT,'registration name version conflict'); END;
