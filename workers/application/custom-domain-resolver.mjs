// D06: Strict read-only custom-hostname resolver contract for the Delivery Worker.
// Reuses merged PR #99 validation/fallback helpers from ./custom-domains.mjs.
// Keeps customer/operator identity, /api/*, /admin*, /app*, /desk*, /activate*, /review*,
// /preview/*, and /i/* pinned to the apex origin (shubhavele.life).
// Resolves ONLY active, non-removed bindings linked to a currently entitled live publication.
// NOT mounted into any production Worker route yet.

import { validateCustomHostname, platformFallbackUrl } from './custom-domains.mjs';

const APEX_ONLY_PREFIXES = ['/api/', '/admin', '/app', '/desk', '/activate', '/review', '/preview/', '/i/'];

export function isApexOnlyPath(pathname = '/') {
  const p = String(pathname || '/');
  return APEX_ONLY_PREFIXES.some((prefix) => p === prefix.replace(/\/$/, '') || p.startsWith(prefix));
}

function parseHostHeader(rawHeader) {
  if (typeof rawHeader !== 'string' || !rawHeader.length || /[\s,/\\?#@[\]]/.test(rawHeader)) {
    return null;
  }
  const parts = rawHeader.split(':');
  if (parts.length > 2) return null;
  if (parts.length === 2 && !/^\d{1,5}$/.test(parts[1])) return null;
  if (parts.length === 2 && (Number(parts[1]) < 1 || Number(parts[1]) > 65535)) return null;
  const host = parts[0].toLowerCase();
  if (!host || host.startsWith('.') || host.endsWith('.')) return null;
  return host;
}

/**
 * Resolves an incoming Host header against custom_domain_bindings, paid entitlements,
 * and live publication state. Fails closed to { mode: 'deny' }.
 */
export async function resolveActiveCustomHostname(env, {
  hostHeader,
  pathname = '/',
  now = Date.now(),
  apexOrigin = 'https://shubhavele.life',
} = {}) {
  if (env?.CUSTOM_DOMAINS_ENABLED !== 'true' || typeof env?.DB?.prepare !== 'function') {
    return { mode: 'deny', reason: 'custom_domains_disabled' };
  }
  if (!Number.isSafeInteger(now) || now <= 0) {
    return { mode: 'deny', reason: 'invalid_clock' };
  }
  const apexHost = new URL(apexOrigin).hostname.toLowerCase();
  const normalizedHost = parseHostHeader(hostHeader);
  if (!normalizedHost) {
    return { mode: 'deny', reason: 'invalid_host_header' };
  }
  if (normalizedHost === apexHost) {
    return { mode: 'apex', reason: 'apex_host' };
  }
  if (isApexOnlyPath(pathname)) {
    return { mode: 'deny', reason: 'apex_only_route', redirectTo: apexOrigin };
  }
  const check = validateCustomHostname(normalizedHost);
  if (!check.ok) {
    return { mode: 'deny', reason: check.error };
  }

  const row = await env.DB.prepare(
    `SELECT b.id, b.site_id, b.public_id, b.owner_id, b.hostname, b.state,
            l.generation, l.revision_id, l.expires_at, l.kind
     FROM custom_domain_bindings b
     JOIN invitations i ON i.id = b.site_id AND i.owner_id = b.owner_id AND i.public_id = b.public_id
     JOIN publication_live l ON l.invitation_id = b.site_id AND l.public_id = b.public_id
     WHERE b.hostname = ?
       AND b.state = 'active'
       AND b.removed_at IS NULL
       AND l.kind = 'live'
       AND (l.expires_at IS NULL OR l.expires_at > ?)
       AND EXISTS (
         SELECT 1 FROM entitlements e
         JOIN payment_orders o ON o.id = e.order_id
         WHERE e.invitation_id = b.site_id
           AND o.invitation_id = b.site_id
           AND o.state = 'paid'
           AND (b.entitlement_order_id IS NULL OR o.id = b.entitlement_order_id)
       )`
  ).bind(check.hostname, now).first();

  if (!row) {
    return { mode: 'deny', reason: 'no_active_binding_or_live_publication' };
  }

  return {
    mode: 'custom',
    bindingId: row.id,
    siteId: row.site_id,
    publicId: row.public_id,
    generation: row.generation,
    revisionId: row.revision_id,
    hostname: row.hostname,
    fallbackUrl: platformFallbackUrl(row.public_id, apexOrigin),
  };
}
