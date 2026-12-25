-- Optional D22 explicit overage-approval ledger.
-- Hard-locks auto_charge_enabled = 0: no automatic overage billing ever occurs.
-- Every additional charge requires an explicit recorded approval with payer, amount,
-- currency, scope, and idempotency key.

CREATE TABLE IF NOT EXISTS overage_charge_approvals (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL,
  payer_id TEXT NOT NULL,
  scope_ref TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3 AND currency NOT GLOB '*[^A-Z]*'),
  auto_charge_enabled INTEGER NOT NULL DEFAULT 0 CHECK (auto_charge_enabled = 0),
  state TEXT NOT NULL CHECK (state IN ('approved', 'denied', 'consumed')),
  approval_ref TEXT,
  denial_reason TEXT,
  recorded_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_overage_approvals_account
  ON overage_charge_approvals (account_id, recorded_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_overage_approvals_no_delete
  BEFORE DELETE ON overage_charge_approvals
  BEGIN SELECT RAISE(ABORT, 'overage_charge_approvals is append-only'); END;
