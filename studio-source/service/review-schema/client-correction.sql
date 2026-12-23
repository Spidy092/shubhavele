-- Isolated review database only. Do not apply as a real D1 migration.
CREATE TABLE correction_scope (
  studio TEXT NOT NULL, project TEXT NOT NULL,
  invitation TEXT NOT NULL UNIQUE REFERENCES invitations(id),
  PRIMARY KEY(studio,project,invitation)
);
CREATE TABLE correction_field (
  studio TEXT NOT NULL, project TEXT NOT NULL, invitation TEXT NOT NULL,
  subject TEXT NOT NULL, field TEXT NOT NULL,
  starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), revoked INTEGER,
  PRIMARY KEY(studio,project,invitation,subject,field),
  FOREIGN KEY(studio,project,invitation) REFERENCES correction_scope
);
CREATE TABLE correction_receipt (
  studio TEXT NOT NULL, project TEXT NOT NULL, invitation TEXT NOT NULL, subject TEXT NOT NULL,
  request_key TEXT NOT NULL, base INTEGER NOT NULL, result INTEGER NOT NULL CHECK(result=base+1),
  submitted TEXT NOT NULL CHECK(json_valid(submitted)),
  original TEXT NOT NULL CHECK(json_valid(original)),
  corrected TEXT NOT NULL CHECK(json_valid(corrected)), recorded INTEGER NOT NULL,
  PRIMARY KEY(studio,project,invitation,subject,request_key),
  FOREIGN KEY(studio,project,invitation) REFERENCES correction_scope
);
