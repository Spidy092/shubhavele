CREATE TABLE IF NOT EXISTS site_rsvp_options (
 invitation_id TEXT PRIMARY KEY REFERENCES invitations(id),
 deadline INTEGER,
 questions TEXT NOT NULL CHECK(json_valid(questions))
);
CREATE TABLE IF NOT EXISTS site_rsvp_details (
 invitation_id TEXT NOT NULL,
 subject TEXT NOT NULL,
 token TEXT NOT NULL,
 details TEXT NOT NULL CHECK(json_valid(details)),
 PRIMARY KEY(invitation_id,subject)
);
