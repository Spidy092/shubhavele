-- Isolated synthetic rehearsal only. Not a production migration or rights issuer.
CREATE TABLE bl_asset (
 studio INTEGER NOT NULL CHECK(studio>0), asset INTEGER NOT NULL CHECK(asset>0),
 retired INTEGER NOT NULL DEFAULT 0 CHECK(retired IN (0,1)), PRIMARY KEY(studio,asset)
) STRICT;
CREATE TABLE bl_intake (
 studio INTEGER NOT NULL, asset INTEGER NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64),
 starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
 PRIMARY KEY(studio,asset,digest), FOREIGN KEY(studio,asset) REFERENCES bl_asset ON DELETE RESTRICT
) STRICT;
CREATE TABLE bl_version (
 studio INTEGER NOT NULL, asset INTEGER NOT NULL, version INTEGER NOT NULL CHECK(version>0),
 digest TEXT NOT NULL CHECK(length(digest)=64), recipe TEXT NOT NULL CHECK(json_valid(recipe)), created INTEGER NOT NULL,
 PRIMARY KEY(studio,asset,version), FOREIGN KEY(studio,asset) REFERENCES bl_asset ON DELETE RESTRICT
) STRICT;
CREATE TRIGGER bl_version_immutable BEFORE UPDATE ON bl_version BEGIN SELECT RAISE(ABORT,'Immutable brand version'); END;
CREATE TABLE bl_project (
 studio INTEGER NOT NULL CHECK(studio>0), project INTEGER NOT NULL CHECK(project>0), revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(studio,project)
) STRICT;
-- Project 0 denotes an explicitly studio-level operation, not all project access.
CREATE TABLE bl_authority (
 studio INTEGER NOT NULL CHECK(studio>0), project INTEGER NOT NULL CHECK(project>=0), subject INTEGER NOT NULL CHECK(subject>0),
 operation TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
 PRIMARY KEY(studio,project,subject,operation)
) STRICT;
CREATE TABLE bl_right (
 studio INTEGER NOT NULL, project INTEGER NOT NULL, asset INTEGER NOT NULL, version INTEGER NOT NULL,
 purpose TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER NOT NULL CHECK(revoked IN (0,1)),
 PRIMARY KEY(studio,project,asset,version,purpose),
 FOREIGN KEY(studio,project) REFERENCES bl_project ON DELETE RESTRICT,
 FOREIGN KEY(studio,asset,version) REFERENCES bl_version ON DELETE RESTRICT
) STRICT;
CREATE TABLE bl_pin (
 studio INTEGER NOT NULL, project INTEGER NOT NULL, slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 64), asset INTEGER NOT NULL, version INTEGER NOT NULL,
 PRIMARY KEY(studio,project,slot), FOREIGN KEY(studio,project) REFERENCES bl_project ON DELETE RESTRICT,
 FOREIGN KEY(studio,asset,version) REFERENCES bl_version ON DELETE RESTRICT
) STRICT;
CREATE TABLE bl_frozen (
 studio INTEGER NOT NULL, project INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 PRIMARY KEY(studio,project,revision), FOREIGN KEY(studio,project) REFERENCES bl_project ON DELETE RESTRICT
) STRICT;
CREATE TABLE bl_frozen_pin (
 studio INTEGER NOT NULL, project INTEGER NOT NULL, revision INTEGER NOT NULL, slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 64), asset INTEGER NOT NULL, version INTEGER NOT NULL,
 PRIMARY KEY(studio,project,revision,slot),
 FOREIGN KEY(studio,project,revision) REFERENCES bl_frozen ON DELETE RESTRICT,
 FOREIGN KEY(studio,asset,version) REFERENCES bl_version ON DELETE RESTRICT
) STRICT;
CREATE TRIGGER bl_frozen_pin_immutable BEFORE UPDATE ON bl_frozen_pin BEGIN SELECT RAISE(ABORT,'Immutable frozen dependency'); END;
CREATE TRIGGER bl_frozen_pin_retained BEFORE DELETE ON bl_frozen_pin BEGIN SELECT RAISE(ABORT,'Frozen dependency retained: retention not yet approved'); END;
CREATE TRIGGER bl_no_reactivate BEFORE UPDATE OF retired ON bl_asset WHEN OLD.retired=1 AND NEW.retired=0
 BEGIN SELECT RAISE(ABORT,'Retirement cannot be silently reversed'); END;
