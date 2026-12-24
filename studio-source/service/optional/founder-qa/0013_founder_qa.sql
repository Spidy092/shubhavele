-- Optional, explicitly noncommercial. Not part of the paid Studio schema/migration list.
CREATE TABLE founder_qa_grants(
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=32 AND id NOT GLOB '*[^0-9a-f]*'), kind TEXT NOT NULL CHECK(kind='founder_qa'),
 owner_subject TEXT NOT NULL CHECK(length(owner_subject)>0), issued_by TEXT NOT NULL CHECK(length(issued_by)>0),
 decision_ref TEXT NOT NULL CHECK(length(decision_ref)>0), issued_at INTEGER NOT NULL DEFAULT(unixepoch()),
 starts_at INTEGER NOT NULL, expires_at INTEGER NOT NULL CHECK(expires_at>starts_at),
 max_workspace_actions INTEGER NOT NULL CHECK(typeof(max_workspace_actions)='integer' AND max_workspace_actions>0),
 max_payload_bytes INTEGER NOT NULL CHECK(typeof(max_payload_bytes)='integer' AND max_payload_bytes BETWEEN 1 AND 2097152),
 max_edits INTEGER NOT NULL CHECK(typeof(max_edits)='integer' AND max_edits>0)
) STRICT;
CREATE INDEX founder_qa_owner ON founder_qa_grants(owner_subject,starts_at,expires_at);
CREATE TABLE founder_qa_revocations(
 grant_id TEXT PRIMARY KEY NOT NULL REFERENCES founder_qa_grants(id), revoked_by TEXT NOT NULL CHECK(length(revoked_by)>0),
 reason TEXT NOT NULL CHECK(length(reason)>0), at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
CREATE VIEW founder_qa_active AS SELECT g.* FROM founder_qa_grants g
 WHERE g.starts_at<=unixepoch() AND g.expires_at>unixepoch()
 AND NOT EXISTS(SELECT 1 FROM founder_qa_revocations r WHERE r.grant_id=g.id);
CREATE TRIGGER founder_qa_nonoverlap BEFORE INSERT ON founder_qa_grants
 WHEN EXISTS(SELECT 1 FROM founder_qa_grants g WHERE g.owner_subject=NEW.owner_subject
 AND g.starts_at<NEW.expires_at AND g.expires_at>NEW.starts_at AND NOT EXISTS(SELECT 1 FROM founder_qa_revocations r WHERE r.grant_id=g.id))
 BEGIN SELECT RAISE(ABORT,'Overlapping founder grant'); END;
CREATE TABLE founder_qa_layout_edits(
 grant_id TEXT NOT NULL REFERENCES founder_qa_grants(id), revision INTEGER NOT NULL,
 actor TEXT NOT NULL, layout TEXT NOT NULL CHECK(layout IN ('hero','mat','diptych','stack','trio','contact')),
 at INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(grant_id,revision)
) STRICT;
CREATE TRIGGER founder_qa_edit_guard BEFORE INSERT ON founder_qa_layout_edits
 WHEN NOT EXISTS(SELECT 1 FROM founder_qa_active a WHERE a.id=NEW.grant_id AND a.owner_subject=NEW.actor
 AND NEW.revision BETWEEN 1 AND a.max_edits
 AND NEW.revision=1+coalesce((SELECT max(e.revision) FROM founder_qa_layout_edits e WHERE e.grant_id=a.id),0))
 BEGIN SELECT RAISE(ABORT,'Founder grant or revision unavailable'); END;
CREATE TRIGGER founder_qa_grant_immutable BEFORE UPDATE ON founder_qa_grants BEGIN SELECT RAISE(ABORT,'Immutable grant'); END;
CREATE TRIGGER founder_qa_grant_no_delete BEFORE DELETE ON founder_qa_grants BEGIN SELECT RAISE(ABORT,'Immutable grant'); END;
CREATE TRIGGER founder_qa_rev_immutable BEFORE UPDATE ON founder_qa_revocations BEGIN SELECT RAISE(ABORT,'Immutable revocation'); END;
CREATE TRIGGER founder_qa_rev_no_delete BEFORE DELETE ON founder_qa_revocations BEGIN SELECT RAISE(ABORT,'Immutable revocation'); END;
CREATE TRIGGER founder_qa_edit_immutable BEFORE UPDATE ON founder_qa_layout_edits BEGIN SELECT RAISE(ABORT,'Immutable edit'); END;
CREATE TRIGGER founder_qa_edit_no_delete BEFORE DELETE ON founder_qa_layout_edits BEGIN SELECT RAISE(ABORT,'Immutable edit'); END;
CREATE TRIGGER founder_qa_no_replacement BEFORE INSERT ON founder_qa_grants
WHEN EXISTS(SELECT 1 FROM founder_qa_grants WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT,'Grant ID already used'); END;
CREATE TRIGGER founder_qa_no_revoke_replacement BEFORE INSERT ON founder_qa_revocations
WHEN EXISTS(SELECT 1 FROM founder_qa_revocations WHERE grant_id=NEW.grant_id) BEGIN SELECT RAISE(ABORT,'Already revoked'); END;
