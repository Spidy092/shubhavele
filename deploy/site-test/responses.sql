CREATE TABLE IF NOT EXISTS site_response_settings (
 invitation_id TEXT PRIMARY KEY REFERENCES invitations(id),
 version INTEGER NOT NULL,
 rsvp INTEGER NOT NULL CHECK(rsvp IN (0,1)),
 guestbook INTEGER NOT NULL CHECK(guestbook IN (0,1))
);
CREATE TABLE IF NOT EXISTS site_responses (
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 subject TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('rsvp','guestbook')),
 token TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
 answer TEXT NOT NULL CHECK(length(answer) BETWEEN 1 AND 400),
 status TEXT NOT NULL CHECK(status IN ('private','pending','approved','hidden')),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(invitation_id,subject,kind)
);
