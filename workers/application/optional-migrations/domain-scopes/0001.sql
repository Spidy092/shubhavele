-- Optional D06 + REQ-124 domain-scope registry (source-only; do NOT apply to production).
-- Explicitly distinguishes all 3 approved domain capabilities:
--   1. customer_invitation_domain       (D06: optional premium customer domain)
--   2. studio_client_invitation_domain  (REQ-124: Studio-branded client invitation hostname)
--   3. studio_dashboard_domain          (REQ-124: separate branded Studio dashboard hostname)
-- No pricing, provider, DNS, or TLS configuration is implied.

CREATE TABLE IF NOT EXISTS domain_scope_bindings (
  id TEXT PRIMARY KEY,
  hostname TEXT NOT NULL,
  scope_kind TEXT NOT NULL CHECK (scope_kind IN (
    'customer_invitation_domain',
    'studio_client_invitation_domain',
    'studio_dashboard_domain'
  )),
  tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
  target_id TEXT NOT NULL CHECK (length(trim(target_id)) > 0),
  fallback_url TEXT NOT NULL CHECK (length(trim(fallback_url)) > 0),
  offer_code TEXT NOT NULL CHECK (length(trim(offer_code)) > 0),
  entitlement_active INTEGER NOT NULL DEFAULT 1 CHECK (entitlement_active IN (0, 1)),
  state TEXT NOT NULL CHECK (state IN ('pending_verification', 'verified', 'active', 'suspended', 'removed')),
  platform_legal_identity_preserved INTEGER NOT NULL DEFAULT 1 CHECK (platform_legal_identity_preserved = 1),
  cross_domain_session_allowed INTEGER NOT NULL DEFAULT 0 CHECK (cross_domain_session_allowed = 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at INTEGER NOT NULL CHECK (created_at > 0),
  updated_at INTEGER NOT NULL CHECK (updated_at > 0),
  removed_at INTEGER,
  CHECK ((state = 'removed' AND removed_at IS NOT NULL) OR (state <> 'removed' AND removed_at IS NULL))
);

-- A single hostname may NEVER be actively bound across two tenants OR two scope kinds.
CREATE UNIQUE INDEX IF NOT EXISTS idx_domain_scope_active_host
  ON domain_scope_bindings (hostname)
  WHERE state <> 'removed';

CREATE TABLE IF NOT EXISTS domain_scope_events (
  id TEXT PRIMARY KEY,
  binding_id TEXT NOT NULL REFERENCES domain_scope_bindings(id),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('registered', 'verified', 'activated', 'suspended', 'detached', 'entitlement_revoked')),
  previous_state TEXT,
  next_state TEXT NOT NULL,
  reason TEXT,
  recorded_at INTEGER NOT NULL CHECK (recorded_at > 0)
);

CREATE TRIGGER IF NOT EXISTS trg_domain_scope_events_no_update
  BEFORE UPDATE ON domain_scope_events
  BEGIN SELECT RAISE(ABORT, 'domain_scope_events is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_domain_scope_events_no_delete
  BEFORE DELETE ON domain_scope_events
  BEGIN SELECT RAISE(ABORT, 'domain_scope_events is append-only'); END;
