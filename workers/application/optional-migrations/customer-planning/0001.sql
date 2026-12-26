-- Review-only engineering-local manual planning store. No live migration,
-- guest/RSVP link, commercial entitlement, payment or retention policy.
-- Invitation and owner IDs are historical references, not transfer authority.
-- A future authorized retention path is not blocked by unconditional FK/delete triggers.
-- @statement
CREATE TABLE customer_planning_modules (
 invitation_id TEXT NOT NULL CHECK(length(invitation_id)=36),
 owner_id TEXT NOT NULL CHECK(length(owner_id) BETWEEN 1 AND 256),
 module TEXT NOT NULL CHECK(module IN ('tasks','seating','accommodation','budgets')),
 selected INTEGER NOT NULL CHECK(selected IN (0,1)),
 version INTEGER NOT NULL CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 9007199254740991),
 items_json TEXT NOT NULL CHECK(json_valid(items_json) AND json_type(items_json)='array'),
 currency TEXT,
 minor_unit_precision INTEGER,
 config_ref TEXT NOT NULL CHECK(length(config_ref)=64 AND config_ref NOT GLOB '*[^0-9a-f]*'),
 created_at INTEGER NOT NULL CHECK(typeof(created_at)='integer' AND created_at>0),
 updated_at INTEGER NOT NULL CHECK(typeof(updated_at)='integer' AND updated_at>=created_at),
 PRIMARY KEY(invitation_id,owner_id,module),
 CHECK((module='budgets' AND currency IS NOT NULL AND length(currency)=3 AND minor_unit_precision IS NOT NULL AND typeof(minor_unit_precision)='integer' AND minor_unit_precision BETWEEN 0 AND 9)
       OR (module<>'budgets' AND currency IS NULL AND minor_unit_precision IS NULL))
);
