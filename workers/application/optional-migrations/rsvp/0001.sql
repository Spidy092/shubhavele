-- Optional source-only RSVP module. Never add to production migration chain without D07/D10 approval.
-- Milliseconds; no email, phone, biometric, ticket or messaging relationship.
CREATE VIEW rsvp_available_publications AS
 SELECT i.id AS site_id,i.public_id,i.owner_id,l.generation,l.revision_id,l.expires_at,r.snapshot
 FROM invitations i JOIN publication_live l ON l.invitation_id=i.id AND l.public_id=i.public_id
 JOIN revisions r ON r.id=l.revision_id AND r.invitation_id=i.id
 JOIN entitlements e ON e.invitation_id=i.id
 JOIN publication_jobs j ON j.invitation_id=i.id AND j.generation=l.generation
 WHERE l.kind='live' AND j.kind='live' AND j.revision_id=l.revision_id AND j.expires_at IS l.expires_at AND j.work_state='done'
 AND (l.expires_at IS NULL OR l.expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER))
 AND NOT EXISTS(SELECT 1 FROM publication_jobs newer WHERE newer.invitation_id=i.id AND newer.generation>l.generation);

-- Pin the product owner as well as publication. A future invitation transfer
-- cannot silently inherit RSVP records or reactivate old guest capabilities.
CREATE TABLE rsvp_site_scopes (
 site_id TEXT NOT NULL REFERENCES invitations(id), generation INTEGER NOT NULL, revision_id TEXT NOT NULL REFERENCES revisions(id),
 owner_id TEXT NOT NULL, PRIMARY KEY(site_id,generation)
);
CREATE TRIGGER rsvp_scope_immutable_update BEFORE UPDATE ON rsvp_site_scopes
 BEGIN SELECT RAISE(ABORT,'RSVP scope immutable'); END;
CREATE TRIGGER rsvp_scope_immutable_delete BEFORE DELETE ON rsvp_site_scopes
 BEGIN SELECT RAISE(ABORT,'RSVP scope immutable'); END;

CREATE TABLE rsvp_event_versions (
 site_id TEXT NOT NULL REFERENCES invitations(id), generation INTEGER NOT NULL, revision_id TEXT NOT NULL REFERENCES revisions(id),
 event_key TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 deadline_ms INTEGER NOT NULL CHECK(deadline_ms>0),
 capacity INTEGER CHECK(capacity IS NULL OR capacity BETWEEN 1 AND 100000),
 details_json TEXT NOT NULL CHECK(json_valid(details_json) AND json_type(details_json)='object'),
 questions_json TEXT NOT NULL CHECK(json_valid(questions_json) AND json_type(questions_json)='array' AND json_array_length(questions_json)<=12),
 recorded_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER)),
 PRIMARY KEY(site_id,generation,event_key,version)
);
CREATE VIEW rsvp_event_heads AS SELECT a.* FROM rsvp_event_versions a
 WHERE a.version=(SELECT max(b.version) FROM rsvp_event_versions b WHERE b.site_id=a.site_id AND b.generation=a.generation AND b.event_key=a.event_key);

CREATE TABLE rsvp_households (
 site_id TEXT NOT NULL REFERENCES invitations(id), generation INTEGER NOT NULL, revision_id TEXT NOT NULL REFERENCES revisions(id),
 household_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 50),
 label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 100),
 token_digest TEXT UNIQUE CHECK(token_digest IS NULL OR length(token_digest)=64),
 active INTEGER NOT NULL CHECK(active IN (0,1)), expires_ms INTEGER NOT NULL CHECK(expires_ms>0),
 PRIMARY KEY(site_id,generation,household_id),
 CHECK((active=1 AND token_digest IS NOT NULL) OR (active=0 AND token_digest IS NULL))
);
CREATE TABLE rsvp_grant_versions (
 site_id TEXT NOT NULL, generation INTEGER NOT NULL, household_id TEXT NOT NULL,
 event_key TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20),
 active INTEGER NOT NULL CHECK(active IN(0,1)),
 guests_json TEXT NOT NULL CHECK(json_valid(guests_json) AND json_type(guests_json)='array' AND json_array_length(guests_json)<=20),
 companion_limit INTEGER NOT NULL CHECK(companion_limit BETWEEN 0 AND 10),
 recorded_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER)),
 PRIMARY KEY(site_id,generation,household_id,event_key,version),
 FOREIGN KEY(site_id,generation,household_id) REFERENCES rsvp_households(site_id,generation,household_id)
);
CREATE VIEW rsvp_grant_heads AS SELECT a.* FROM rsvp_grant_versions a
 WHERE a.version=(SELECT max(b.version) FROM rsvp_grant_versions b WHERE b.site_id=a.site_id AND b.generation=a.generation AND b.household_id=a.household_id AND b.event_key=a.event_key);

CREATE TABLE rsvp_responses (
 site_id TEXT NOT NULL, generation INTEGER NOT NULL, household_id TEXT NOT NULL,event_key TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 50), config_version INTEGER NOT NULL, grant_version INTEGER NOT NULL,
 request_id TEXT NOT NULL, request_digest TEXT NOT NULL CHECK(length(request_digest)=64),
 status TEXT NOT NULL CHECK(status IN('attending','declined','cancelled')),
 attendees_json TEXT NOT NULL CHECK(json_valid(attendees_json) AND json_type(attendees_json)='array'),
 companions_json TEXT NOT NULL CHECK(json_valid(companions_json) AND json_type(companions_json)='array'),
 answers_json TEXT NOT NULL CHECK(json_valid(answers_json) AND json_type(answers_json)='object'),
 headcount INTEGER NOT NULL CHECK(headcount>=0 AND headcount<=30 AND headcount=json_array_length(attendees_json)+json_array_length(companions_json)),
 recorded_ms INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER)),
 PRIMARY KEY(site_id,generation,household_id,event_key,version),
 UNIQUE(site_id,generation,household_id,event_key,request_id),
 FOREIGN KEY(site_id,generation,event_key,config_version) REFERENCES rsvp_event_versions(site_id,generation,event_key,version),
 FOREIGN KEY(site_id,generation,household_id,event_key,grant_version) REFERENCES rsvp_grant_versions(site_id,generation,household_id,event_key,version),
 CHECK((status='attending' AND headcount>0) OR (status IN ('declined','cancelled') AND headcount=0))
);
CREATE INDEX rsvp_response_event_lookup ON rsvp_responses(site_id,generation,event_key,household_id,version);
CREATE INDEX rsvp_grant_event_lookup ON rsvp_grant_versions(site_id,generation,event_key,household_id,version);
CREATE VIEW rsvp_response_heads AS SELECT a.* FROM rsvp_responses a
 WHERE a.version=(SELECT max(b.version) FROM rsvp_responses b WHERE b.site_id=a.site_id AND b.generation=a.generation AND b.household_id=a.household_id AND b.event_key=a.event_key);
-- Expiring a bearer capability does not free a confirmed place. Explicit host revocation does.
-- A changed grant retains the earlier count until explicitly cancelled or replaced.
CREATE VIEW rsvp_capacity_usage AS
 SELECT r.site_id,r.generation,r.event_key,r.household_id,r.headcount
 FROM rsvp_response_heads r JOIN rsvp_households h USING(site_id,generation,household_id)
 JOIN rsvp_grant_heads g USING(site_id,generation,household_id,event_key)
 WHERE h.active=1 AND g.active=1;

CREATE TRIGGER rsvp_config_immutable_update BEFORE UPDATE ON rsvp_event_versions
 BEGIN SELECT RAISE(ABORT,'RSVP config immutable'); END;
CREATE TRIGGER rsvp_config_immutable_delete BEFORE DELETE ON rsvp_event_versions
 BEGIN SELECT RAISE(ABORT,'RSVP config immutable'); END;
CREATE TRIGGER rsvp_grant_immutable_update BEFORE UPDATE ON rsvp_grant_versions
 BEGIN SELECT RAISE(ABORT,'RSVP grant immutable'); END;
CREATE TRIGGER rsvp_grant_immutable_delete BEFORE DELETE ON rsvp_grant_versions
 BEGIN SELECT RAISE(ABORT,'RSVP grant immutable'); END;
CREATE TRIGGER rsvp_response_immutable_update BEFORE UPDATE ON rsvp_responses
 BEGIN SELECT RAISE(ABORT,'RSVP response immutable'); END;
CREATE TRIGGER rsvp_response_immutable_delete BEFORE DELETE ON rsvp_responses
 BEGIN SELECT RAISE(ABORT,'RSVP response immutable'); END;
