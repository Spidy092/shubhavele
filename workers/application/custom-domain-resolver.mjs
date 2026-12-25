// D06: Strict read-only custom-hostname resolver contract for the Delivery Worker.
// Keeps customer/operator identity, /api/auth/*, /admin/*, /desk/*, and /i/* pinned
// to the apex origin (shubhavele.life). A custom hostname resolves ONLY to its exact
// active, verified, currently entitled live invitation generation — never drafts or previews.

const RESERVED_SUFFIXES = ['shubhavele.life', 'workers.dev', 'pages.dev', 'localhost', 'local', 'internal', 'arpa'];
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const APEX_ONLY_PREFIXES = ['/api/', '/admin', '/app', '/desk', '/activate', '/review', '/preview/', '/i/'];

function validateCustomHostname(rawHost) {
  if (typeof rawHost !== 'string' || !rawHost.length) return { ok: false, error: 'hostname_required' };
  if (rawHost !== rawHost.trim() || rawHost !== rawHost.toLowerCase()) return { ok: false, error: 'hostname_must_be_trimmed_lowercase' };
  if (rawHost.length > 253 || rawHost.includes('://') || /[/?#@:\s*]/.test(rawHost) || rawHost.endsWith('.')) return { ok: false, error: 'hostname_invalid_syntax' };
  if (IPV4_RE.test(rawHost)) return { ok: false, error: 'hostname_ip_not_allowed' };
  const labels = rawHost.split('.');
  if (labels.length < 2 || labels.some((l) => !LABEL_RE.test(l) || l.startsWith('xn--'))) return { ok: false, error: 'hostname_invalid_label' };
  if (RESERVED_SUFFIXES.some((s) => rawHost === s || rawHost.endsWith('.' + s))) return { ok: false, error: 'hostname_reserved' };
  return { ok: true, hostname: rawHost };
}

function platformFallbackUrl(publicId, origin = 'https://shubhavele.life') {
  return `${String(origin).replace(/\/+$/, '')}/i/${encodeURIComponent(String(publicId || ''))}/`;
}

export function isApexOnlyPath(pathname = '/') {
  const p = String(pathname || '/');
  return APEX_ONLY_PREFIXES.some((prefix) => p === prefix.replace(/\/$/, '') || p.startsWith(prefix));
}

/**
 * Resolves an incoming Host header against custom_domain_bindings and live publication state.
 * Fails closed to { mode: 'deny' } on any mismatch, suspension, removal, or apex-only route.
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
  const apexHost = new URL(apexOrigin).hostname.toLowerCase();
  const normalizedHost = String(hostHeader || '').split(':')[0].trim().toLowerCase();
  if (!normalizedHost || normalizedHost === apexHost) {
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
       AND (l.expires_at IS NULL OR l.expires_at > ?)`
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
