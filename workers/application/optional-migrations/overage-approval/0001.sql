-- Optional D22 explicit overage-approval ledger.
-- Hard-locks auto_charge_enabled = 0: no automatic overage billing ever occurs.
-- Append-only: neither UPDATE nor DELETE is permitted on approvals or cancellations.
-- Supports optional explicit expires_at and append-only cancellation records.
-- Do NOT apply to production until explicit D22 route review and billing authorization.

CREATE TABLE IF NOT EXISTS overage_charge_approvals (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL CHECK (length(trim(account_id)) > 0),
  payer_id TEXT NOT NULL CHECK (length(trim(payer_id)) > 0),
  scope_ref TEXT NOT NULL CHECK (length(trim(scope_ref)) > 0),
  plan_code TEXT NOT NULL CHECK (length(trim(plan_code)) > 0),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3 AND currency NOT GLOB '*[^A-Z]*'),
  auto_charge_enabled INTEGER NOT NULL DEFAULT 0 CHECK (auto_charge_enabled = 0),
  state TEXT NOT NULL CHECK (state IN ('approved', 'denied', 'consumed')),
  approval_ref TEXT,
  denial_reason TEXT,
  expires_at INTEGER,
  recorded_at INTEGER NOT NULL CHECK (recorded_at > 0),
  CHECK ((state = 'approved' AND approval_ref IS NOT NULL AND length(trim(approval_ref)) > 0) OR state <> 'approved'),
  CHECK (expires_at IS NULL OR expires_at > recorded_at)
);

CREATE INDEX IF NOT EXISTS idx_overage_approvals_account
  ON overage_charge_approvals (account_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS overage_approval_cancellations (
  id TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL UNIQUE REFERENCES overage_charge_approvals(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL CHECK (length(trim(account_id)) > 0),
  payer_id TEXT NOT NULL CHECK (length(trim(payer_id)) > 0),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  cancelled_at INTEGER NOT NULL CHECK (cancelled_at > 0)
);

CREATE TRIGGER IF NOT EXISTS trg_overage_approvals_no_update
  BEFORE UPDATE ON overage_charge_approvals
  BEGIN SELECT RAISE(ABORT, 'overage_charge_approvals is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_overage_approvals_no_delete
  BEFORE DELETE ON overage_charge_approvals
  BEGIN SELECT RAISE(ABORT, 'overage_charge_approvals is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_overage_cancellations_no_update
  BEFORE UPDATE ON overage_approval_cancellations
  BEGIN SELECT RAISE(ABORT, 'overage_approval_cancellations is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_overage_cancellations_no_delete
  BEFORE DELETE ON overage_approval_cancellations
  BEGIN SELECT RAISE(ABORT, 'overage_approval_cancellations is append-only'); END;
