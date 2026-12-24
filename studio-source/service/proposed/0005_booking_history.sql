-- Isolated Studio D1, optional after 0003. One immutable row per ceremony revision.
CREATE TABLE photo_booking_history (
 studio_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 booking_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 state TEXT NOT NULL CHECK(state IN ('enquiry','tentative','confirmed','cancelled','delivered')),
 starts INTEGER NOT NULL,
 ends INTEGER NOT NULL CHECK(ends>starts),
 crew TEXT NOT NULL CHECK(json_valid(crew) AND json_type(crew)='array'),
 details TEXT NOT NULL CHECK(json_valid(details)),
 actor TEXT NOT NULL,
 recorded INTEGER NOT NULL DEFAULT(unixepoch()),
 reason TEXT,
 PRIMARY KEY(studio_id,booking_id,revision),
 FOREIGN KEY(studio_id,project_id) REFERENCES photo_projects(studio_id,id),
 CHECK((state='cancelled')=(reason IS NOT NULL))
);
CREATE INDEX photo_calendar ON photo_booking_history(studio_id,starts,ends);
CREATE VIEW photo_current_bookings AS SELECT h.* FROM photo_booking_history h
 WHERE NOT EXISTS(SELECT 1 FROM photo_booking_history newer WHERE newer.studio_id=h.studio_id
 AND newer.booking_id=h.booking_id AND newer.revision>h.revision);
CREATE TRIGGER photo_booking_keep BEFORE DELETE ON photo_booking_history
BEGIN SELECT RAISE(ABORT,'Booking history is immutable'); END;
CREATE TRIGGER photo_booking_frozen BEFORE UPDATE ON photo_booking_history
BEGIN SELECT RAISE(ABORT,'Booking history is immutable'); END;
