// D06: Optional custom-domains application module (default OFF).
// Manages plan eligibility, hostname validation, DNS TXT ownership verification state,
// tenant collision prevention, suspension on entitlement loss, removal, and fallback URLs.
// Does NOT perform live DNS lookups or Cloudflare TLS provisioning — Agent 4 attaches a
// verified provider adapter and routing configuration before production activation.

const RESERVED_SUFFIXES = [
  'shubhavele.life',
  'workers.dev',
  'pages.dev',
  'localhost',
  'local',
  'internal',
  'arpa',
];

const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(bytes = 24) {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  return 'sv-verify-' + Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function customDomainsEnabled(env) {
  return env?.CUSTOM_DOMAINS_ENABLED === 'true' && typeof env?.DB?.prepare === 'function';
}

export function platformFallbackUrl(publicId, origin = 'https://shubhavele.life') {
  const cleanOrigin = String(origin || 'https://shubhavele.life').replace(/\/+$/, '');
  return `${cleanOrigin}/i/${encodeURIComponent(String(publicId || ''))}/`;
}

/**
 * Strictly validates a customer-supplied custom hostname.
 * Rejects URLs, ports, paths, uppercase/whitespace, trailing dots, wildcards,
 * IP literals, Unicode/punycode labels, and reserved platform domains.
 */
export function validateCustomHostname(rawHost, { extraReserved = [] } = {}) {
  if (typeof rawHost !== 'string' || !rawHost.length) {
    return { ok: false, error: 'hostname_required' };
  }
  if (rawHost !== rawHost.trim() || rawHost !== rawHost.toLowerCase()) {
    return { ok: false, error: 'hostname_must_be_trimmed_lowercase' };
  }
  if (rawHost.length > 253) {
    return { ok: false, error: 'hostname_too_long' };
  }
  if (rawHost.includes('://') || /[/?#@:\s*]/.test(rawHost) || rawHost.endsWith('.')) {
    return { ok: false, error: 'hostname_invalid_syntax' };
  }
  if (IPV4_RE.test(rawHost)) {
    return { ok: false, error: 'hostname_ip_not_allowed' };
  }
  const labels = rawHost.split('.');
  if (labels.length < 2) {
    return { ok: false, error: 'hostname_requires_domain' };
  }
  for (const label of labels) {
    if (!LABEL_RE.test(label) || label.startsWith('xn--')) {
      return { ok: false, error: 'hostname_invalid_label' };
    }
  }
  const blocked = [...RESERVED_SUFFIXES, ...extraReserved.map((s) => String(s).toLowerCase())];
  for (const suffix of blocked) {
    if (rawHost === suffix || rawHost.endsWith('.' + suffix)) {
      return { ok: false, error: 'hostname_reserved' };
    }
  }
  return { ok: true, hostname: rawHost };
}

/**
 * Evaluates plan eligibility using Super Admin configured plan codes (never hardcoded prices).
 * Passing an empty allowedPlans list fails closed.
 */
export function checkCustomDomainEligibility({
  featureEnabled = false,
  hasActiveEntitlement = false,
  planCode = null,
  allowedPlans = [],
} = {}) {
  if (!featureEnabled) {
    return { eligible: false, reason: 'feature_disabled' };
  }
  if (!hasActiveEntitlement) {
    return { eligible: false, reason: 'active_entitlement_required' };
  }
  const allowSet = new Set(Array.isArray(allowedPlans) ? allowedPlans.filter((p) => typeof p === 'string' && p.length > 0) : []);
  if (!allowSet.size) {
    return { eligible: false, reason: 'no_eligible_plans_configured' };
  }
  if (!planCode || !allowSet.has(planCode)) {
    return { eligible: false, reason: 'plan_not_eligible' };
  }
  return { eligible: true, reason: 'eligible' };
}

function bindingDto(row, origin) {
  if (!row) return null;
  return {
    id: row.id,
    siteId: row.site_id,
    publicId: row.public_id,
    hostname: row.hostname,
    state: row.state,
    planCode: row.plan_code ?? null,
    txtRecordName: row.txt_record_name,
    verificationMethod: row.verification_method,
    verifiedAt: row.verified_at ?? null,
    activatedAt: row.activated_at ?? null,
    suspendedReason: row.suspended_reason ?? null,
    removedAt: row.removed_at ?? null,
    removedReason: row.removed_reason ?? null,
    version: row.version,
    fallbackUrl: platformFallbackUrl(row.public_id, origin),
    fallbackActive: true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Requests a new custom domain binding for an authorized owner site.
 * Returns the one-time plaintext DNS TXT verification token ONLY in this creation response;
 * stores only its SHA-256 digest in D1.
 */
export async function requestCustomDomain(env, input, now = Date.now()) {
  if (!customDomainsEnabled(env)) {
    return { ok: false, status: 403, error: 'custom_domains_disabled' };
  }
  const {
    siteId,
    publicId,
    ownerId,
    hostname: rawHost,
    planCode,
    entitlementOrderId = null,
    hasActiveEntitlement = false,
    allowedPlans = [],
    superAdminEnabled = false,
  } = input || {};

  if (!SAFE_ID_RE.test(siteId || '') || !SAFE_ID_RE.test(publicId || '') || !SAFE_ID_RE.test(ownerId || '')) {
    return { ok: false, status: 400, error: 'invalid_scope' };
  }
  const eligibility = checkCustomDomainEligibility({
    featureEnabled: superAdminEnabled,
    hasActiveEntitlement,
    planCode,
    allowedPlans,
  });
  if (!eligibility.eligible) {
    return { ok: false, status: 403, error: eligibility.reason, fallbackUrl: platformFallbackUrl(publicId, env.APP_ORIGIN) };
  }
  const hostCheck = validateCustomHostname(rawHost);
  if (!hostCheck.ok) {
    return { ok: false, status: 400, error: hostCheck.error, fallbackUrl: platformFallbackUrl(publicId, env.APP_ORIGIN) };
  }
  const hostname = hostCheck.hostname;
  const id = crypto.randomUUID();
  const txtToken = randomToken(24);
  const txtDigest = await sha256Hex(txtToken);
  const txtRecordName = `_shubhavele-verify.${hostname}`;
  const eventId = crypto.randomUUID();

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO custom_domain_bindings
         (id, site_id, public_id, owner_id, hostname, state, plan_code, entitlement_order_id,
          txt_record_name, txt_challenge_digest, verification_method, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pending_verification', ?, ?, ?, ?, 'dns_txt', 1, ?, ?)`
      ).bind(id, siteId, publicId, ownerId, hostname, planCode, entitlementOrderId, txtRecordName, txtDigest, now, now),
      env.DB.prepare(
        `INSERT INTO custom_domain_events
         (id, binding_id, site_id, hostname, actor_id, actor_role, action, previous_state, next_state, reason, recorded_at)
         VALUES (?, ?, ?, ?, ?, 'owner', 'requested', NULL, 'pending_verification', 'owner_request', ?)`
      ).bind(eventId, id, siteId, hostname, ownerId, now),
    ]);
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('UNIQUE constraint')) {
      return { ok: false, status: 409, error: 'hostname_or_site_already_bound', fallbackUrl: platformFallbackUrl(publicId, env.APP_ORIGIN) };
    }
    return { ok: false, status: 503, error: 'domain_storage_unavailable' };
  }

  const row = await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ?').bind(id).first();
  return {
    ok: true,
    status: 201,
    binding: bindingDto(row, env.APP_ORIGIN),
    verification: {
      recordType: 'TXT',
      recordName: txtRecordName,
      recordValue: txtToken,
      note: 'Shown once. Add this DNS TXT record to verify ownership. Your shubhavele.life fallback link remains active.',
    },
  };
}

/**
 * Records DNS TXT ownership verification from a trusted server/provider verifier.
 * Compares SHA-256 digest of observed TXT value against the stored challenge digest.
 */
export async function verifyCustomDomainOwnership(env, {
  bindingId,
  ownerId,
  observedTxtValues = [],
  evidenceRef = null,
  actorRole = 'system',
}, now = Date.now()) {
  if (!customDomainsEnabled(env)) {
    return { ok: false, status: 403, error: 'custom_domains_disabled' };
  }
  const row = await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ? AND owner_id = ?')
    .bind(bindingId, ownerId).first();
  if (!row || row.state !== 'pending_verification') {
    return { ok: false, status: 404, error: 'pending_binding_not_found' };
  }
  const values = Array.isArray(observedTxtValues) ? observedTxtValues : [];
  let matched = false;
  for (const val of values) {
    if (typeof val === 'string' && (await sha256Hex(val.trim())) === row.txt_challenge_digest) {
      matched = true;
      break;
    }
  }
  if (!matched) {
    await env.DB.prepare(
      `INSERT INTO custom_domain_events
       (id, binding_id, site_id, hostname, actor_id, actor_role, action, previous_state, next_state, reason, evidence_ref, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, 'verification_failed', 'pending_verification', 'pending_verification', 'txt_mismatch', ?, ?)`
    ).bind(crypto.randomUUID(), row.id, row.site_id, row.hostname, ownerId, actorRole, evidenceRef, now).run();
    return { ok: false, status: 422, error: 'dns_txt_verification_failed', fallbackUrl: platformFallbackUrl(row.public_id, env.APP_ORIGIN) };
  }
  const [upd] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE custom_domain_bindings
       SET state = 'verified', verified_at = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND owner_id = ? AND state = 'pending_verification' AND version = ?`
    ).bind(now, now, row.id, ownerId, row.version),
    env.DB.prepare(
      `INSERT INTO custom_domain_events
       (id, binding_id, site_id, hostname, actor_id, actor_role, action, previous_state, next_state, reason, evidence_ref, recorded_at)
       SELECT ?, id, site_id, hostname, ?, ?, 'verified', 'pending_verification', 'verified', 'dns_txt_matched', ?, ?
       FROM custom_domain_bindings WHERE id = ? AND owner_id = ? AND state = 'verified' AND verified_at = ?`
    ).bind(crypto.randomUUID(), ownerId, actorRole, evidenceRef, now, row.id, ownerId, now),
  ]);
  if (!upd.meta?.changes) {
    return { ok: false, status: 409, error: 'binding_state_changed' };
  }
  const updated = await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ?').bind(row.id).first();
  return { ok: true, status: 200, binding: bindingDto(updated, env.APP_ORIGIN) };
}

/**
 * Suspends a custom domain (for example, entitlement loss or admin hold) while keeping
 * the stable shubhavele.life fallback link intact.
 */
export async function suspendCustomDomain(env, {
  bindingId,
  actorId,
  actorRole = 'system',
  reason = 'entitlement_lost',
  evidenceRef = null,
}, now = Date.now()) {
  if (!customDomainsEnabled(env)) {
    return { ok: false, status: 403, error: 'custom_domains_disabled' };
  }
  const row = await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ?').bind(bindingId).first();
  if (!row || !['pending_verification', 'verified', 'active'].includes(row.state)) {
    return { ok: false, status: 404, error: 'active_binding_not_found' };
  }
  const action = reason === 'entitlement_lost' ? 'entitlement_lost' : 'suspended';
  const [upd] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE custom_domain_bindings
       SET state = 'suspended', suspended_reason = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ? AND state IN ('pending_verification', 'verified', 'active')`
    ).bind(reason, now, row.id, row.version),
    env.DB.prepare(
      `INSERT INTO custom_domain_events
       (id, binding_id, site_id, hostname, actor_id, actor_role, action, previous_state, next_state, reason, evidence_ref, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'suspended', ?, ?, ?)`
    ).bind(crypto.randomUUID(), row.id, row.site_id, row.hostname, actorId, actorRole, action, row.state, reason, evidenceRef, now),
  ]);
  if (!upd.meta?.changes) {
    return { ok: false, status: 409, error: 'binding_state_changed' };
  }
  const updated = await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ?').bind(row.id).first();
  return { ok: true, status: 200, binding: bindingDto(updated, env.APP_ORIGIN) };
}

/**
 * Removes a custom domain binding for its owner (or Super Admin) and falls back cleanly
 * to the permanent provider link.
 */
export async function removeCustomDomain(env, {
  bindingId,
  actorId,
  actorRole = 'owner',
  reason = 'owner_removed',
}, now = Date.now()) {
  if (!customDomainsEnabled(env)) {
    return { ok: false, status: 403, error: 'custom_domains_disabled' };
  }
  const row = actorRole === 'super_admin'
    ? await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ?').bind(bindingId).first()
    : await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ? AND owner_id = ?').bind(bindingId, actorId).first();
  if (!row || row.state === 'removed') {
    return { ok: false, status: 404, error: 'binding_not_found' };
  }
  const [upd] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE custom_domain_bindings
       SET state = 'removed', removed_at = ?, removed_reason = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ? AND state <> 'removed'`
    ).bind(now, reason, now, row.id, row.version),
    env.DB.prepare(
      `INSERT INTO custom_domain_events
       (id, binding_id, site_id, hostname, actor_id, actor_role, action, previous_state, next_state, reason, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, 'removed', ?, 'removed', ?, ?)`
    ).bind(crypto.randomUUID(), row.id, row.site_id, row.hostname, actorId, actorRole, row.state, reason, now),
  ]);
  if (!upd.meta?.changes) {
    return { ok: false, status: 409, error: 'binding_state_changed' };
  }
  const updated = await env.DB.prepare('SELECT * FROM custom_domain_bindings WHERE id = ?').bind(row.id).first();
  return { ok: true, status: 200, binding: bindingDto(updated, env.APP_ORIGIN) };
}

/**
 * Renders an accessible, 320px-first HTML panel for the D06 customer domain settings UI.
 * No external scripts; zero secrets exposed.
 */
export function renderCustomDomainPanel({
  eligible = false,
  eligibilityReason = 'feature_disabled',
  binding = null,
  fallbackUrl = 'https://shubhavele.life/',
  connectAction = '/app/domains/connect',
  removeAction = '/app/domains/remove',
} = {}) {
  const statusLabel = binding ? binding.state.replace(/_/g, ' ') : 'not connected';
  const fallbackSection = `<p class="domain-fallback"><strong>Permanent fallback link:</strong> <a href="${escapeHtml(fallbackUrl)}">${escapeHtml(fallbackUrl)}</a> — the platform address stays the same if a custom domain is pending, suspended, or removed. Current publication and guest access are not confirmed by this domain status.</p>`;

  if (!eligible && !binding) {
    return `<section class="panel" aria-labelledby="custom-domain-heading">
  <h2 id="custom-domain-heading">Custom domain (optional)</h2>
  <p>Status: <strong>unavailable</strong> (${escapeHtml(eligibilityReason.replace(/_/g, ' '))}).</p>
  ${fallbackSection}
</section>`;
  }

  if (!binding) {
    return `<section class="panel" aria-labelledby="custom-domain-heading">
  <h2 id="custom-domain-heading">Custom domain (optional)</h2>
  <p>Connect your own domain to display this invitation. DNS ownership verification and TLS provisioning are required before activation.</p>
  ${fallbackSection}
  <form method="post" action="${escapeHtml(connectAction)}">
    <label for="custom-domain-input">Domain name</label>
    <input id="custom-domain-input" name="hostname" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="invites.example.com" required maxlength="253" />
    <button type="submit">Request domain verification</button>
  </form>
</section>`;
  }

  const verifyBlock = binding.state === 'pending_verification'
    ? `<p>Add this DNS <code>TXT</code> record at your domain registrar:</p>
  <dl><dt>Record name</dt><dd><code>${escapeHtml(binding.txtRecordName)}</code></dd></dl>
  <p class="muted">The verification token is shown only once when created. Rotate or remove and re-request if you need a new token.</p>`
    : '';

  const removeBlock = binding.state !== 'removed'
    ? `<form method="post" action="${escapeHtml(removeAction)}">
    <input type="hidden" name="bindingId" value="${escapeHtml(binding.id)}" />
    <button type="submit" class="secondary">Remove custom domain</button>
  </form>`
    : '';

  return `<section class="panel" aria-labelledby="custom-domain-heading">
  <h2 id="custom-domain-heading">Custom domain (optional)</h2>
  <dl>
    <dt>Domain</dt><dd><code>${escapeHtml(binding.hostname)}</code></dd>
    <dt>Status</dt><dd><strong>${escapeHtml(statusLabel)}</strong></dd>
  </dl>
  ${verifyBlock}
  ${fallbackSection}
  ${removeBlock}
</section>`;
}
