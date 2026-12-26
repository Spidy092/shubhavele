-- Review-only additive organizer draft deadline receipt. Existing disabled
-- UTC-only rows retain exact instant and NULL zone data; no retrofit or
-- event association, active offer, admission, payment or migration deploy.
-- @statement
ALTER TABLE event_registration_offer_draft_versions ADD COLUMN deadline_zone_contract TEXT;
-- @statement
ALTER TABLE event_registration_offer_draft_versions ADD COLUMN deadline_local_datetime TEXT;
-- @statement
ALTER TABLE event_registration_offer_draft_versions ADD COLUMN deadline_time_zone TEXT;
-- @statement
ALTER TABLE event_registration_offer_draft_versions ADD COLUMN deadline_offset_minutes INTEGER CHECK (
 (deadline_zone_contract IS NULL AND deadline_local_datetime IS NULL AND deadline_time_zone IS NULL AND deadline_offset_minutes IS NULL)
 OR
 (deadline_zone_contract IS NOT NULL AND deadline_zone_contract='registration-deadline-zone/v1'
  AND deadline_local_datetime IS NOT NULL AND typeof(deadline_local_datetime)='text' AND length(deadline_local_datetime)=23
  AND deadline_time_zone IS NOT NULL AND typeof(deadline_time_zone)='text' AND length(deadline_time_zone) BETWEEN 1 AND 128
  AND deadline_offset_minutes IS NOT NULL AND typeof(deadline_offset_minutes)='integer' AND deadline_offset_minutes BETWEEN -1440 AND 1440)
);
-- An older binary must not append a UTC-only version after this exact
-- registration has accepted a zoned receipt. Other legacy scopes retain
-- their previous INSERT path; retention and deletion are unchanged.
-- @statement
CREATE TRIGGER event_registration_draft_no_zone_regression BEFORE INSERT ON event_registration_offer_draft_versions
WHEN NEW.deadline_zone_contract IS NULL AND EXISTS (
 SELECT 1 FROM event_registration_offer_draft_versions v
 WHERE v.invitation_id=NEW.invitation_id AND v.owner_id=NEW.owner_id AND v.event_key=NEW.event_key
 AND v.version<NEW.version AND v.deadline_zone_contract IS NOT NULL
)
BEGIN SELECT RAISE(ABORT,'registration draft deadline zone required'); END;
