// D15: Optional opt-in Studio white-label branding and consent-gated portfolio.
// Tenant-isolated; storefront checkout strictly remains disabled.

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeHttpsUrl(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:') return false;
    return u.toString();
  } catch {
    return false;
  }
}

export async function setStudioBranding(db, {
  studioId,
  actorId,
  optInEnabled = false,
  displayName = null,
  accentHex = null,
  logoUrl = null,
}, now = Date.now()) {
  if (!studioId || !actorId) return { ok: false, status: 400, error: 'invalid_scope' };
  const cleanName = displayName === null ? null : String(displayName).trim();
  if (cleanName !== null && (cleanName.length < 2 || cleanName.length > 80)) {
    return { ok: false, status: 400, error: 'invalid_display_name' };
  }
  if (accentHex !== null && !HEX_COLOR_RE.test(accentHex)) {
    return { ok: false, status: 400, error: 'invalid_accent_hex' };
  }
  const safeLogo = safeHttpsUrl(logoUrl);
  if (safeLogo === false) {
    return { ok: false, status: 400, error: 'logo_must_be_https_url' };
  }
  await db.prepare(
    `INSERT INTO studio_white_label_profiles
     (studio_id, opt_in_enabled, display_name, accent_hex, logo_url, storefront_checkout_enabled, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(studio_id) DO UPDATE SET
       opt_in_enabled = excluded.opt_in_enabled,
       display_name = excluded.display_name,
       accent_hex = excluded.accent_hex,
       logo_url = excluded.logo_url,
       storefront_checkout_enabled = 0,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  ).bind(studioId, optInEnabled ? 1 : 0, cleanName, accentHex, safeLogo, actorId, now).run();
  return {
    ok: true,
    status: 200,
    profile: {
      studioId,
      optInEnabled: Boolean(optInEnabled),
      displayName: cleanName,
      accentHex,
      logoUrl: safeLogo,
      storefrontCheckoutEnabled: false,
    },
  };
}

export async function publishPortfolioItem(db, {
  studioId,
  projectId,
  title,
  consentGranted = false,
  consentActorId,
  consentVersion,
}, now = Date.now()) {
  if (!consentGranted) {
    return { ok: false, status: 403, error: 'explicit_client_consent_required' };
  }
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (cleanTitle.length < 2 || cleanTitle.length > 120 || !consentActorId || !consentVersion) {
    return { ok: false, status: 400, error: 'invalid_portfolio_item' };
  }
  const id = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO studio_portfolio_items
     (id, studio_id, project_id, title, consent_granted, consent_actor_id, consent_version, consented_at, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?, 'published', ?, ?)`
  ).bind(id, studioId, projectId, cleanTitle, consentActorId, consentVersion, now, now, now).run();
  return { ok: true, status: 201, id, state: 'published' };
}

export async function withdrawPortfolioItem(db, { studioId, itemId }, now = Date.now()) {
  const res = await db.prepare(
    `UPDATE studio_portfolio_items
     SET state = 'removed', consent_granted = 0, withdrawn_at = ?, updated_at = ?
     WHERE id = ? AND studio_id = ? AND state <> 'removed'`
  ).bind(now, now, itemId, studioId).run();
  if (!res.meta?.changes) return { ok: false, status: 404, error: 'portfolio_item_not_found' };
  return { ok: true, status: 200, id: itemId, state: 'removed', withdrawnAt: now };
}
