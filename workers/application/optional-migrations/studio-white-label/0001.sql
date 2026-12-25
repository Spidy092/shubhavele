-- Optional D15 opt-in white-label Studio branding and consent-gated portfolio schema.
-- Storefront checkout remains strictly disabled (undecided by owner).

CREATE TABLE IF NOT EXISTS studio_white_label_profiles (
  studio_id TEXT PRIMARY KEY,
  opt_in_enabled INTEGER NOT NULL DEFAULT 0 CHECK (opt_in_enabled IN (0, 1)),
  display_name TEXT,
  accent_hex TEXT CHECK (accent_hex IS NULL OR (length(accent_hex) = 7 AND substr(accent_hex, 1, 1) = '#' AND substr(accent_hex, 2) NOT GLOB '*[^0-9a-fA-F]*')),
  logo_url TEXT,
  storefront_checkout_enabled INTEGER NOT NULL DEFAULT 0 CHECK (storefront_checkout_enabled = 0),
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_portfolio_items (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  consent_granted INTEGER NOT NULL CHECK (consent_granted IN (0, 1)),
  consent_actor_id TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  withdrawn_at INTEGER,
  state TEXT NOT NULL CHECK (state IN ('draft', 'published', 'removed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((state = 'published' AND consent_granted = 1 AND withdrawn_at IS NULL) OR state <> 'published')
);

CREATE INDEX IF NOT EXISTS idx_studio_portfolio_tenant
  ON studio_portfolio_items (studio_id, state, updated_at DESC);
