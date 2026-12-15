-- Cashfree sandbox orders; amounts are integer paise, timestamps UTC epoch ms.
CREATE TABLE payment_orders (
  id TEXT PRIMARY KEY,
  invitation_id TEXT NOT NULL REFERENCES invitations(id),
  revision_id TEXT NOT NULL REFERENCES revisions(id),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa >= 100),
  currency TEXT NOT NULL CHECK (currency = 'INR'),
  provider TEXT NOT NULL CHECK (provider = 'cashfree_sandbox'),
  idempotency_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('creating','active','paid_pending','paid','expired','superseded')),
  provider_order_id TEXT UNIQUE,
  payment_session_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_checked_at INTEGER NOT NULL DEFAULT 0,
  paid_at INTEGER
);
CREATE UNIQUE INDEX one_open_payment_order ON payment_orders(invitation_id)
  WHERE state IN ('creating','active','paid_pending');
CREATE INDEX payment_reconciliation ON payment_orders(state,last_checked_at,created_at);
CREATE INDEX payment_order_by_invitation ON payment_orders(invitation_id,created_at);

-- Every distinct, independently verified capture is auditable, including
-- cases where another successful capture already won the entitlement.
CREATE TABLE payment_captures (
  provider_payment_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES payment_orders(id),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa >= 100),
  currency TEXT NOT NULL CHECK (currency = 'INR'),
  verified_at INTEGER NOT NULL
);
CREATE INDEX capture_by_order ON payment_captures(order_id);

CREATE TABLE entitlements (
  invitation_id TEXT PRIMARY KEY REFERENCES invitations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES payment_orders(id),
  granted_at INTEGER NOT NULL
);
