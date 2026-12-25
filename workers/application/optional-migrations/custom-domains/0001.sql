-- Optional D06 custom-domains ledger. Do not add to the default production migration
-- chain until Agent 4 completes DNS/TLS provisioning, tenant routing and rollback checks.
-- Always preserves the stable provider fallback URL (https://shubhavele.life/i/<public_id>/).

CREATE TABLE IF NOT EXISTS custom_domain_bindings (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  public_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  hostname TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending_verification', 'verified', 'active', 'suspended', 'removed')),
  plan_code TEXT,
  entitlement_order_id TEXT,
  txt_record_name TEXT NOT NULL,
  txt_challenge_digest TEXT NOT NULL CHECK (length(txt_challenge_digest) = 64 AND txt_challenge_digest NOT GLOB '*[^0-9a-f]*'),
  verification_method TEXT NOT NULL DEFAULT 'dns_txt' CHECK (verification_method = 'dns_txt'),
  verified_at INTEGER,
  activated_at INTEGER,
  suspended_reason TEXT,
  removed_at INTEGER,
  removed_reason TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((state = 'removed' AND removed_at IS NOT NULL) OR (state <> 'removed' AND removed_at IS NULL))
);

-- At most one non-removed binding per normalized hostname prevents cross-tenant takeover.
CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_domains_active_hostname
  ON custom_domain_bindings (hostname)
  WHERE state <> 'removed';

-- At most one non-removed custom domain per invitation site.
CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_domains_active_site
  ON custom_domain_bindings (site_id)
  WHERE state <> 'removed';

CREATE INDEX IF NOT EXISTS idx_custom_domains_owner
  ON custom_domain_bindings (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS custom_domain_events (
  id TEXT PRIMARY KEY,
  binding_id TEXT NOT NULL REFERENCES custom_domain_bindings(id),
  site_id TEXT NOT NULL,
  hostname TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('owner', 'super_admin', 'system')),
  action TEXT NOT NULL CHECK (action IN ('requested', 'verified', 'activated', 'suspended', 'restored', 'removed', 'verification_failed', 'entitlement_lost')),
  previous_state TEXT,
  next_state TEXT NOT NULL,
  reason TEXT,
  evidence_ref TEXT,
  recorded_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_domain_events_binding
  ON custom_domain_events (binding_id, recorded_at ASC);

CREATE TRIGGER IF NOT EXISTS trg_custom_domain_events_no_update
  BEFORE UPDATE ON custom_domain_events
  BEGIN SELECT RAISE(ABORT, 'custom_domain_events is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_custom_domain_events_no_delete
  BEFORE DELETE ON custom_domain_events
  BEGIN SELECT RAISE(ABORT, 'custom_domain_events is append-only'); END;
