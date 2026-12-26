-- Review-only canonical TEST payment schema proposal. Not a deployable migration.
-- Requires an atomic batch, exact reviewed baseline (0001-0005), stopped legacy
-- writers, inventoried optional consumers, backup and controller approval.
-- NEVER disguise a Razorpay order as legacy Cashfree or create a second ledger.
-- @statement
CREATE TABLE _razorpay_review_guard (ok INTEGER NOT NULL CHECK (ok=1));
-- @statement
INSERT INTO _razorpay_review_guard(ok) SELECT CASE WHEN NOT EXISTS (
 SELECT 1 FROM sqlite_schema
 WHERE sql IS NOT NULL AND name NOT IN (
   'payment_orders','payment_captures','entitlements',
   'one_open_payment_order','payment_reconciliation','payment_order_by_invitation','capture_by_order'
 )
 AND (instr(lower(sql),'payment_orders')>0 OR instr(lower(sql),'payment_captures')>0 OR instr(lower(sql),'entitlements')>0)
) THEN 1 ELSE 0 END;
-- @statement
DROP TABLE _razorpay_review_guard;
-- @statement
ALTER TABLE payment_orders RENAME TO _razorpay_legacy_orders;
-- @statement
ALTER TABLE payment_captures RENAME TO _razorpay_legacy_captures;
-- @statement
ALTER TABLE entitlements RENAME TO _razorpay_legacy_entitlements;
-- @statement
CREATE TABLE payment_orders (
 id TEXT PRIMARY KEY,
 invitation_id TEXT NOT NULL REFERENCES invitations(id),
 revision_id TEXT NOT NULL REFERENCES revisions(id),
 amount_paisa INTEGER NOT NULL CHECK (amount_paisa >= 100),
 currency TEXT NOT NULL CHECK (currency='INR'),
 provider TEXT NOT NULL CHECK (provider IN ('cashfree_sandbox','razorpay')),
 idempotency_key TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL CHECK (state IN ('creating','active','paid_pending','paid','expired','superseded')),
 provider_order_id TEXT,
 payment_session_id TEXT,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 last_checked_at INTEGER NOT NULL DEFAULT 0,
 paid_at INTEGER,
 hosting_offer TEXT,
 hosting_days INTEGER CHECK (hosting_days BETWEEN 1 AND 36500),
 provider_mode TEXT NOT NULL DEFAULT 'sandbox',
 merchant_ref TEXT,
 provider_receipt TEXT,
 payer_subject TEXT,
 CHECK (
  (provider='cashfree_sandbox' AND provider_mode='sandbox' AND
   ((merchant_ref IS NULL AND provider_receipt IS NULL AND payer_subject IS NULL) OR
    (merchant_ref IS NOT NULL AND provider_receipt IS NOT NULL AND payer_subject IS NOT NULL))) OR
  (provider='razorpay' AND provider_mode='test' AND merchant_ref IS NOT NULL
   AND provider_receipt IS NOT NULL AND payer_subject IS NOT NULL AND payment_session_id IS NULL
   AND typeof(amount_paisa)='integer' AND amount_paisa BETWEEN 100 AND 100000000
   AND (provider_order_id IS NULL OR
     (length(provider_order_id) BETWEEN 7 AND 128 AND substr(provider_order_id,1,6)='order_'
      AND substr(provider_order_id,7) NOT GLOB '*[^A-Za-z0-9]*')))
 ),
 CHECK (merchant_ref IS NULL OR (length(merchant_ref) BETWEEN 1 AND 128 AND merchant_ref NOT GLOB '*[^A-Za-z0-9_-]*')),
 CHECK (provider_receipt IS NULL OR (length(provider_receipt) BETWEEN 1 AND 40 AND provider_receipt NOT GLOB '*[^A-Za-z0-9_-]*')),
 CHECK (payer_subject IS NULL OR length(trim(payer_subject)) BETWEEN 1 AND 128),
 UNIQUE(id,provider,provider_mode,merchant_ref,amount_paisa,currency)
);
-- @statement
CREATE TABLE payment_captures (
 provider_payment_id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL REFERENCES payment_orders(id),
 amount_paisa INTEGER NOT NULL CHECK (amount_paisa >= 100),
 currency TEXT NOT NULL CHECK (currency='INR'),
 verified_at INTEGER NOT NULL,
 provider TEXT NOT NULL DEFAULT 'cashfree_sandbox',
 provider_mode TEXT NOT NULL DEFAULT 'sandbox',
 merchant_ref TEXT,
 external_payment_id TEXT,
 CHECK (
   (provider='cashfree_sandbox' AND provider_mode='sandbox' AND
    ((merchant_ref IS NULL AND external_payment_id IS NULL) OR
     (merchant_ref IS NOT NULL AND external_payment_id=provider_payment_id AND external_payment_id IS NOT NULL))) OR
   (provider='razorpay' AND provider_mode='test' AND merchant_ref IS NOT NULL AND external_payment_id IS NOT NULL
    AND length(external_payment_id) BETWEEN 5 AND 128 AND substr(external_payment_id,1,4)='pay_'
    AND substr(external_payment_id,5) NOT GLOB '*[^A-Za-z0-9]*'
    AND provider_payment_id='razorpay:test:'||merchant_ref||':'||external_payment_id)
 ),
 FOREIGN KEY(order_id,provider,provider_mode,merchant_ref,amount_paisa,currency)
   REFERENCES payment_orders(id,provider,provider_mode,merchant_ref,amount_paisa,currency)
);
-- @statement
CREATE TABLE entitlements (
 invitation_id TEXT PRIMARY KEY REFERENCES invitations(id),
 order_id TEXT NOT NULL UNIQUE REFERENCES payment_orders(id),
 granted_at INTEGER NOT NULL
);
-- @statement
INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,
 provider_order_id,payment_session_id,created_at,expires_at,last_checked_at,paid_at,hosting_offer,hosting_days)
 SELECT id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,
 provider_order_id,payment_session_id,created_at,expires_at,last_checked_at,paid_at,hosting_offer,hosting_days
 FROM _razorpay_legacy_orders;
-- @statement
INSERT INTO payment_captures(provider_payment_id,order_id,amount_paisa,currency,verified_at)
 SELECT provider_payment_id,order_id,amount_paisa,currency,verified_at FROM _razorpay_legacy_captures;
-- @statement
INSERT INTO entitlements(invitation_id,order_id,granted_at)
 SELECT invitation_id,order_id,granted_at FROM _razorpay_legacy_entitlements;
-- @statement
DROP TABLE _razorpay_legacy_entitlements;
-- @statement
DROP TABLE _razorpay_legacy_captures;
-- @statement
DROP TABLE _razorpay_legacy_orders;
-- @statement
CREATE UNIQUE INDEX one_open_payment_order ON payment_orders(invitation_id)
 WHERE state IN ('creating','active','paid_pending');
-- @statement
CREATE INDEX payment_reconciliation ON payment_orders(state,last_checked_at,created_at);
-- @statement
CREATE INDEX payment_order_by_invitation ON payment_orders(invitation_id,created_at);
-- @statement
CREATE INDEX capture_by_order ON payment_captures(order_id);
-- @statement
-- Keep historical Cashfree uniqueness without inventing its merchant identity.
CREATE UNIQUE INDEX cashfree_order_id_legacy ON payment_orders(provider_order_id)
 WHERE provider='cashfree_sandbox' AND provider_order_id IS NOT NULL;
-- @statement
CREATE UNIQUE INDEX payment_order_scoped_provider_id ON payment_orders(provider,provider_mode,merchant_ref,provider_order_id)
 WHERE merchant_ref IS NOT NULL AND provider_order_id IS NOT NULL;
-- @statement
CREATE UNIQUE INDEX payment_order_scoped_receipt ON payment_orders(provider,provider_mode,merchant_ref,provider_receipt)
 WHERE merchant_ref IS NOT NULL;
-- @statement
CREATE UNIQUE INDEX payment_capture_scoped_external_id ON payment_captures(provider,provider_mode,merchant_ref,external_payment_id)
 WHERE merchant_ref IS NOT NULL;
-- @statement
-- New bound records cannot be silently re-pinned. Existing legacy rows keep
-- their old historical unknown scope. No retention/deletion policy is invented.
CREATE TRIGGER payment_order_binding_immutable BEFORE UPDATE ON payment_orders
WHEN OLD.provider IS NOT NEW.provider OR OLD.provider_mode IS NOT NEW.provider_mode
 OR OLD.merchant_ref IS NOT NEW.merchant_ref OR OLD.provider_receipt IS NOT NEW.provider_receipt
 OR OLD.payer_subject IS NOT NEW.payer_subject
 OR (OLD.merchant_ref IS NOT NULL AND (
 OLD.id IS NOT NEW.id OR OLD.invitation_id IS NOT NEW.invitation_id OR OLD.revision_id IS NOT NEW.revision_id
 OR OLD.amount_paisa IS NOT NEW.amount_paisa OR OLD.currency IS NOT NEW.currency
 OR OLD.idempotency_key IS NOT NEW.idempotency_key OR OLD.created_at IS NOT NEW.created_at
 OR OLD.expires_at IS NOT NEW.expires_at OR OLD.hosting_offer IS NOT NEW.hosting_offer
 OR OLD.hosting_days IS NOT NEW.hosting_days
 OR (OLD.provider_order_id IS NOT NULL AND OLD.provider_order_id IS NOT NEW.provider_order_id)))
BEGIN SELECT RAISE(ABORT,'immutable payment order binding'); END;
-- @statement
-- Reject legacy-shaped captures against a bound order, including null FK
-- components. A capture row is audit data, never proof or a grant by itself.
CREATE TRIGGER payment_capture_scope BEFORE INSERT ON payment_captures
WHEN NOT EXISTS (
 SELECT 1 FROM payment_orders o WHERE o.id=NEW.order_id
 AND o.provider=NEW.provider AND o.provider_mode=NEW.provider_mode
 AND o.merchant_ref IS NEW.merchant_ref
 AND (o.merchant_ref IS NULL OR (o.amount_paisa=NEW.amount_paisa AND o.currency=NEW.currency))
)
BEGIN SELECT RAISE(ABORT,'capture binding mismatch'); END;
-- @statement
CREATE TRIGGER payment_capture_bound_immutable BEFORE UPDATE ON payment_captures
WHEN OLD.merchant_ref IS NOT NULL OR NEW.merchant_ref IS NOT NULL
BEGIN SELECT RAISE(ABORT,'immutable bound capture'); END;
