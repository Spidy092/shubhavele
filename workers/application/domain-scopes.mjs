// D06 + REQ-124 (2026-12-25T11:12:58Z): Three distinct domain capabilities.
//   1. customer_invitation_domain      — D06 optional premium customer domain
//   2. studio_client_invitation_domain — REQ-124 optional Studio-branded client invitation hostname
//   3. studio_dashboard_domain         — REQ-124 separate branded Studio dashboard hostname
//
// Strictly preserves:
// - Tenant separation & global active hostname uniqueness across ALL 3 scopes.
// - Explicit configured offer/entitlement gate (zero invented prices/providers/DNS/TLS).
// - Platform legal/payee identity truthfulness.
// - Zero inherited guest sessions across domains.
// - Stable fallback URLs on suspension, entitlement loss, or detachment.
// - Super Admin paths NEVER exposed on any custom or Studio-branded hostname.

import { validateCustomHostname, platformFallbackUrl } from './custom-domains.mjs';

export const DOMAIN_SCOPES = Object.freeze([
  'customer_invitation_domain',
  'studio_client_invitation_domain',
  'studio_dashboard_domain',
]);

const INVITATION_BLOCKED_PREFIXES = ['/api/', '/admin', '/app', '/desk', '/activate', '/review', '/preview/', '/i/'];
const STUDIO_DASHBOARD_BLOCKED_PREFIXES = ['/admin', '/api/auth/operator', '/api/super-admin', '/i/', '/preview/', '/share-preview/'];

export function defaultFallbackForScope(scopeKind, targetId, apexOrigin = 'https://shubhavele.life') {
  const cleanOrigin = String(apexOrigin).replace(/\/+$/, '');
  if (scopeKind === 'studio_dashboard_domain') {
    return `${cleanOrigin}/desk/`;
  }
  return platformFallbackUrl(targetId, cleanOrigin);
}

export function isPathBlockedForScope(scopeKind, pathname = '/') {
  const p = String(pathname || '/');
  const blocked = scopeKind === 'studio_dashboard_domain'
    ? STUDIO_DASHBOARD_BLOCKED_PREFIXES
    : INVITATION_BLOCKED_PREFIXES;
  return blocked.some((prefix) => p === prefix.replace(/\/$/, '') || p.startsWith(prefix));
}

export async function registerDomainScopeBinding(db, {
  featureEnabled = false,
  hostname,
  scopeKind,
  tenantId,
  targetId,
  offerCode,
  actorId,
  apexOrigin = 'https://shubhavele.life',
}, now = Date.now()) {
  if (!featureEnabled) {
    return { ok: false, status: 403, error: 'domain_scopes_disabled' };
  }
  if (!DOMAIN_SCOPES.includes(scopeKind)) {
    return { ok: false, status: 400, error: 'invalid_domain_scope' };
  }
  if (!tenantId || !targetId || !offerCode || !actorId) {
    return { ok: false, status: 400, error: 'explicit_scope_and_offer_required' };
  }
  const hostCheck = validateCustomHostname(hostname);
  if (!hostCheck.ok) {
    return { ok: false, status: 400, error: hostCheck.error };
  }

  const id = crypto.randomUUID();
  const fallbackUrl = defaultFallbackForScope(scopeKind, targetId, apexOrigin);
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO domain_scope_bindings
         (id, hostname, scope_kind, tenant_id, target_id, fallback_url, offer_code,
          entitlement_active, state, platform_legal_identity_preserved, cross_domain_session_allowed,
          version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending_verification', 1, 0, 1, ?, ?)`
      ).bind(id, hostCheck.hostname, scopeKind, tenantId, targetId, fallbackUrl, offerCode, now, now),
      db.prepare(
        `INSERT INTO domain_scope_events
         (id, binding_id, actor_id, action, previous_state, next_state, reason, recorded_at)
         VALUES (?, ?, ?, 'registered', NULL, 'pending_verification', ?, ?)`
      ).bind(crypto.randomUUID(), id, actorId, `scope:${scopeKind}`, now),
    ]);
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE constraint')) {
      return { ok: false, status: 409, error: 'hostname_already_bound', fallbackUrl };
    }
    return { ok: false, status: 503, error: 'domain_scope_storage_unavailable' };
  }

  return {
    ok: true,
    status: 201,
    binding: {
      id,
      hostname: hostCheck.hostname,
      scopeKind,
      tenantId,
      targetId,
      fallbackUrl,
      offerCode,
      state: 'pending_verification',
      platformLegalIdentityPreserved: true,
      crossDomainSessionAllowed: false,
    },
  };
}

export async function resolveDomainScopeRequest(db, {
  featureEnabled = false,
  hostHeader,
  pathname = '/',
  apexOrigin = 'https://shubhavele.life',
} = {}) {
  if (!featureEnabled) return { mode: 'deny', reason: 'domain_scopes_disabled' };
  if (typeof hostHeader !== 'string' || !hostHeader || /[\s,/\\?#@[\]]/.test(hostHeader)) {
    return { mode: 'deny', reason: 'invalid_host_header' };
  }
  const host = hostHeader.split(':')[0].toLowerCase();
  const apexHost = new URL(apexOrigin).hostname.toLowerCase();
  if (host === apexHost) return { mode: 'apex', reason: 'apex_host' };

  const row = await db.prepare(
    `SELECT * FROM domain_scope_bindings
     WHERE hostname = ? AND state = 'active' AND entitlement_active = 1 AND removed_at IS NULL`
  ).bind(host).first();
  if (!row) return { mode: 'deny', reason: 'binding_not_active_or_entitled' };

  if (isPathBlockedForScope(row.scope_kind, pathname)) {
    return { mode: 'deny', reason: 'route_blocked_for_scope', fallbackUrl: row.fallback_url };
  }

  return {
    mode: row.scope_kind,
    bindingId: row.id,
    tenantId: row.tenant_id,
    targetId: row.target_id,
    hostname: row.hostname,
    fallbackUrl: row.fallback_url,
    platformLegalIdentityPreserved: true,
    crossDomainSessionAllowed: false,
  };
}

export async function detachDomainScopeBinding(db, {
  bindingId,
  tenantId,
  actorId,
  reason = 'detached',
  revokeEntitlement = false,
}, now = Date.now()) {
  const row = await db.prepare(
    'SELECT * FROM domain_scope_bindings WHERE id = ? AND tenant_id = ? AND state <> ?'
  ).bind(bindingId, tenantId, 'removed').first();
  if (!row) return { ok: false, status: 404, error: 'binding_not_found' };

  const nextState = revokeEntitlement ? 'suspended' : 'removed';
  const action = revokeEntitlement ? 'entitlement_revoked' : 'detached';
  const [upd] = await db.batch([
    db.prepare(
      `UPDATE domain_scope_bindings
       SET state = ?,
           entitlement_active = CASE WHEN ? = 1 THEN 0 ELSE entitlement_active END,
           removed_at = CASE WHEN ? = 'removed' THEN ? ELSE NULL END,
           version = version + 1,
           updated_at = ?
       WHERE id = ? AND tenant_id = ? AND version = ?`
    ).bind(nextState, revokeEntitlement ? 1 : 0, nextState, now, now, row.id, tenantId, row.version),
    db.prepare(
      `INSERT INTO domain_scope_events
       (id, binding_id, actor_id, action, previous_state, next_state, reason, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), row.id, actorId, action, row.state, nextState, reason, now),
  ]);
  if (!upd.meta?.changes) return { ok: false, status: 409, error: 'binding_state_changed' };
  return {
    ok: true,
    status: 200,
    bindingId: row.id,
    state: nextState,
    fallbackUrl: row.fallback_url,
    fallbackPreserved: true,
    accessRevoked: true,
  };
}
