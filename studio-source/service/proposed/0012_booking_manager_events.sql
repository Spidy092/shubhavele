-- Proposed isolated Studio booking-manager designation audit. Not an effective grant.
-- No migration runner/route imports this file. Existing membership and assignment states stay unchanged.
CREATE TABLE photo_booking_manager_events (
 studio_id TEXT NOT NULL,
 subject TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>0),
 state TEXT NOT NULL CHECK(state IN('approved','revoked','invalidated')),
 owner_actor TEXT,
 membership_loss_subject TEXT,
 recorded INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(studio_id,subject,revision),
 FOREIGN KEY(studio_id,subject) REFERENCES photo_studio_memberships(studio_id,subject),
 FOREIGN KEY(studio_id,owner_actor) REFERENCES photo_studio_memberships(studio_id,subject),
 FOREIGN KEY(studio_id,membership_loss_subject) REFERENCES photo_studio_memberships(studio_id,subject),
 CHECK((state='invalidated' AND owner_actor IS NULL AND membership_loss_subject IS NOT NULL)
 OR (state IN('approved','revoked') AND owner_actor IS NOT NULL AND subject<>owner_actor AND membership_loss_subject IS NULL))
);
CREATE VIEW photo_current_booking_manager_designations AS
 SELECT e.* FROM photo_booking_manager_events e WHERE NOT EXISTS(
 SELECT 1 FROM photo_booking_manager_events newer WHERE newer.studio_id=e.studio_id
 AND newer.subject=e.subject AND newer.revision>e.revision);
CREATE TRIGGER photo_booking_manager_event_scope BEFORE INSERT ON photo_booking_manager_events
WHEN (NEW.state IN('approved','revoked') AND NOT EXISTS(
 SELECT 1 FROM photo_studios s JOIN photo_studio_memberships owner
 ON owner.studio_id=s.id AND owner.subject=s.owner_subject AND owner.active=1
 WHERE s.id=NEW.studio_id AND s.owner_subject=NEW.owner_actor))
 OR (NEW.state='approved' AND NOT EXISTS(SELECT 1 FROM photo_studio_memberships m
 WHERE m.studio_id=NEW.studio_id AND m.subject=NEW.subject AND m.active=1))
 OR (NEW.state='invalidated' AND NOT EXISTS(SELECT 1 FROM photo_studio_memberships lost
 JOIN photo_studios s ON s.id=lost.studio_id WHERE lost.studio_id=NEW.studio_id
 AND lost.subject=NEW.membership_loss_subject AND lost.active=0
 AND (lost.subject=NEW.subject OR lost.subject=s.owner_subject)))
 OR NEW.revision<>COALESCE((SELECT max(revision) FROM photo_booking_manager_events
 WHERE studio_id=NEW.studio_id AND subject=NEW.subject),0)+1
 OR (NEW.state='approved' AND COALESCE((SELECT state FROM photo_current_booking_manager_designations
 WHERE studio_id=NEW.studio_id AND subject=NEW.subject),'')='approved')
 OR (NEW.state IN('revoked','invalidated') AND COALESCE((SELECT state FROM photo_current_booking_manager_designations
 WHERE studio_id=NEW.studio_id AND subject=NEW.subject),'')<>'approved')
BEGIN SELECT RAISE(ABORT,'Booking designation review constraint'); END;
CREATE TRIGGER photo_booking_manager_event_fixed BEFORE UPDATE ON photo_booking_manager_events
BEGIN SELECT RAISE(ABORT,'Booking designation history is immutable'); END;
CREATE TRIGGER photo_booking_manager_event_keep BEFORE DELETE ON photo_booking_manager_events
BEGIN SELECT RAISE(ABORT,'Booking designation history is immutable'); END;

-- Owner-confirmed: access loss invalidates existing designation; restoring active membership does not restore it.
-- Append only to the new review audit; do not mutate the pre-existing membership/control flow.
CREATE TRIGGER photo_booking_manager_membership_loss AFTER UPDATE OF active ON photo_studio_memberships
WHEN OLD.active=1 AND NEW.active=0
BEGIN INSERT INTO photo_booking_manager_events(studio_id,subject,revision,state,membership_loss_subject)
 SELECT d.studio_id,d.subject,d.revision+1,'invalidated',NEW.subject
 FROM photo_current_booking_manager_designations d JOIN photo_studios s ON s.id=d.studio_id
 WHERE d.studio_id=NEW.studio_id AND d.state='approved' AND (d.subject=NEW.subject OR s.owner_subject=NEW.subject); END;
