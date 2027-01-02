-- NONSHIPPING: existing optional hosting reminder intents table is installed ONLY
-- in the disposable grace fixture. No schema/config is applied to a live Worker.
CREATE VIEW local_calendar_reminder_current_terms AS
SELECT i.id AS invitation_id,i.public_id,i.owner_id,l.generation,l.revision_id,
 l.expires_at,l.observed_at,o.id AS order_id,o.paid_at,e.granted_at,o.created_at AS order_created_at,
 o.amount_paisa,o.currency,p.offer_id,p.offer_version,p.paid_revision_id,
 c.sold_json,c.target_json,c.activation_json,c.receipt_json,
 (SELECT MIN(k.verified_at) FROM payment_captures k WHERE k.order_id=o.id
  AND k.amount_paisa=o.amount_paisa AND k.currency=o.currency
  AND length(trim(k.provider_payment_id))>0 AND typeof(k.verified_at)='integer'
  AND k.verified_at=e.granted_at) AS capture_verified_at
FROM invitations i
JOIN publication_live l ON l.invitation_id=i.id AND l.public_id=i.public_id
JOIN publication_jobs j ON j.invitation_id=i.id AND j.generation=l.generation
JOIN revisions r ON r.id=l.revision_id AND r.invitation_id=i.id
JOIN entitlements e ON e.invitation_id=i.id
JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=i.id
JOIN revisions purchased ON purchased.id=o.revision_id AND purchased.invitation_id=i.id
JOIN local_hosting_calendar_order_pin p ON p.order_id=o.id
JOIN calendar_first_live_rehearsal c ON c.invitation_id=i.id AND c.order_id=o.id AND c.public_id=i.public_id
JOIN publication_jobs initial ON initial.invitation_id=i.id AND initial.generation=1
 AND initial.request_key='purchase:'||o.id AND initial.kind='live' AND initial.revision_id=o.revision_id
WHERE l.kind='live' AND l.generation>=2 AND j.kind='live' AND j.work_state='done'
 AND j.revision_id=l.revision_id AND j.expires_at=l.expires_at
 AND initial.expires_at IS NULL AND o.hosting_days IS NULL AND o.hosting_offer IS NULL
 AND o.state='paid' AND o.provider='cashfree_sandbox' AND o.currency='INR'
 AND typeof(o.amount_paisa)='integer' AND o.amount_paisa BETWEEN 100 AND 100000000
 AND p.invitation_id=i.id AND p.paid_revision_id=o.revision_id
 AND p.amount_paisa=o.amount_paisa AND p.currency=o.currency AND p.order_created_at=o.created_at
 AND p.offer_id IN ('standard-invitation','premium-invitation','signature-invitation')
 AND p.offer_version BETWEEN 1 AND 9007199254740991 AND p.months=12 AND p.calendar='Asia/Kolkata'
 AND c.activation_json IS NOT NULL AND c.receipt_json IS NOT NULL
 AND json_valid(c.sold_json) AND json_valid(c.target_json) AND json_valid(c.activation_json) AND json_valid(c.receipt_json)
 AND json_extract(c.target_json,'$.kind')='calendar-first-grace-live-v1'
 AND json_extract(c.target_json,'$.graceDays')=15 AND json_extract(c.target_json,'$.policyRevision')='owner-8299948189'
 AND typeof(l.expires_at)='integer' AND l.expires_at BETWEEN 1 AND 8639998704000000
 AND json_extract(c.activation_json,'$.expiresAtMs')=l.expires_at
 AND typeof(o.paid_at)='integer' AND o.paid_at>0 AND typeof(o.created_at)='integer' AND o.created_at<=o.paid_at
 AND typeof(e.granted_at)='integer' AND e.granted_at=o.paid_at AND initial.created_at=e.granted_at
 AND typeof(l.observed_at)='integer' AND typeof(j.created_at)='integer' AND j.created_at>=e.granted_at AND l.observed_at>=j.created_at
 AND NOT EXISTS(SELECT 1 FROM publication_jobs n WHERE n.invitation_id=i.id AND n.generation>l.generation);
