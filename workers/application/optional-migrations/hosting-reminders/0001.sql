-- Optional source-only D05 / REQ-057 reminder intents. Not a production migration.
-- Millisecond UTC clock. Never creates an external message or changes hosting rights.
-- Only an already observed paid, finite-term publication with exact completed job is eligible.
CREATE VIEW hosting_reminder_current_terms AS
 SELECT i.id AS invitation_id,i.public_id,i.owner_id,l.generation,o.id AS order_id,
        l.expires_at,l.observed_at,e.granted_at,o.paid_at,
        (SELECT min(c.verified_at) FROM payment_captures c
          WHERE c.order_id=o.id AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency
          AND length(trim(c.provider_payment_id))>0
          AND typeof(c.verified_at)='integer' AND c.verified_at>=0) AS capture_verified_at
 FROM invitations i
 JOIN publication_live l ON l.invitation_id=i.id AND l.public_id=i.public_id
 JOIN publication_jobs j ON j.invitation_id=i.id AND j.generation=l.generation
 JOIN revisions r ON r.id=l.revision_id AND r.invitation_id=i.id
 JOIN entitlements e ON e.invitation_id=i.id
 JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=i.id
 JOIN revisions purchase ON purchase.id=o.revision_id AND purchase.invitation_id=i.id
 WHERE l.kind='live' AND j.kind='live' AND j.work_state='done'
   AND j.revision_id=l.revision_id AND j.expires_at=l.expires_at
   AND typeof(l.expires_at)='integer' AND l.expires_at BETWEEN 1 AND 9007197958740991
   AND o.state='paid' AND typeof(o.paid_at)='integer' AND o.paid_at>=0
   AND typeof(e.granted_at)='integer' AND e.granted_at>=0
   AND typeof(l.observed_at)='integer' AND l.observed_at>=0
   AND typeof(o.hosting_days)='integer' AND o.hosting_days BETWEEN 1 AND 36500
   AND o.hosting_offer IS NOT NULL AND length(trim(o.hosting_offer))>0
   AND NOT EXISTS (SELECT 1 FROM publication_jobs newer
                    WHERE newer.invitation_id=i.id AND newer.generation>l.generation);

-- Exactly one durable intent per purchased site term and notice kind. A same-term
-- content republication cannot create duplicate notices. Ownership is an audit fence,
-- NOT purchaser or recipient proof. No email, contact, title, event or message content.
CREATE TABLE hosting_reminder_intents (
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 order_id TEXT NOT NULL REFERENCES payment_orders(id),
 expires_at INTEGER NOT NULL CHECK(expires_at BETWEEN 1 AND 9007197958740991),
 kind TEXT NOT NULL CHECK(kind IN ('grace-entered','grace-expired')
                           OR kind GLOB 'pre-expiry-[0-9]*d'),
 owner_id_at_plan TEXT NOT NULL,
 generation_at_plan INTEGER NOT NULL CHECK(generation_at_plan BETWEEN 1 AND 9007199254740991),
 planned_at INTEGER NOT NULL CHECK(planned_at>=0 AND planned_at<=9007199254740991),
 PRIMARY KEY(invitation_id,order_id,expires_at,kind)
);
