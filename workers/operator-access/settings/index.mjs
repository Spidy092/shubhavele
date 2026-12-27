import {customerSettingsAction} from './customer-store.mjs';
// Private service-binding adapter for Super Admin configurable business settings.
// Implements owner-2026-12-25.md decisions D03, D04, D05, D06, D07, D10, D17, D19, D21, D22.
// Never bind to a public route. Unapproved numeric limits remain null (never guessed).
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Referrer-Policy': 'no-referrer',
    },
  });

const deny = (code = 'settings_scope_required', status = 403) => json({ error: code }, status);
const shape = (o, keys) =>
  o !== null && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isUuidV4 = (x) =>
  typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const isPosInt = (x) => Number.isSafeInteger(x) && x > 0;
const isLangTag = (x) => typeof x === 'string' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(x);
const REASONS = new Set(['owner-decision', 'policy-update', 'correction']);

// Hard-locked values per 25 Dec 2026 owner decisions (enforced in both JS and SQL triggers).
const LOCKED_KEYS = new Map([
  ['biometrics.enabled', false],
  ['billing.auto_overage_enabled', false],
  ['rsvp.default_enabled', false],
  ['previews.shared_limit', 3],
]);

const VALIDATORS = {
  'languages.launch': (v) =>
    Array.isArray(v) && v.length === 3 && ['en', 'kn', 'hi'].every((l) => v.includes(l)) && new Set(v).size === 3,
  'languages.additional': (v) =>
    Array.isArray(v) && v.length <= 20 && v.every(isLangTag) && new Set(v.map(tag => tag.toLowerCase())).size === v.length &&
    !['en', 'kn', 'hi'].some((l) => v.includes(l)),
  'hosting.default_duration_days': (v) => v === null || (isPosInt(v) && v <= 3650),
  'hosting.grace_days': (v) => isPosInt(v) && v <= 365,
  'hosting.reminder_offsets_days': (v) =>
    Array.isArray(v) && v.length <= 10 &&
    v.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 365) &&
    new Set(v).size === v.length,
  'domains.custom_enabled': (v) => typeof v === 'boolean',
  'rsvp.default_enabled': (v) => v === false,
  'previews.shared_limit': (v) => v === 3,
  'studio.default_seat_limit': (v) => v === null || (isPosInt(v) && v <= 500),
  'studio.trial_enabled': (v) => typeof v === 'boolean',
  'studio.trial_duration_days': (v) => v === null || (isPosInt(v) && v <= 90),
  'studio.trial_storage_bytes': (v) => v === null || (isPosInt(v) && v <= 100 * 1024 ** 3),
  'studio.trial_seat_limit': (v) => v === null || isPosInt(v),
  'studio.trial_project_limit': (v) => v === null || isPosInt(v),
  'studio.trial_photo_limit': (v) => v === null || isPosInt(v),
  'retention.invitation_days': (v) => v === null || (isPosInt(v) && v <= 3650),
  'retention.studio_proof_days': (v) => v === null || (isPosInt(v) && v <= 3650),
  'retention.live_event_days': (v) => v === null || (isPosInt(v) && v <= 3650),
  'retention.support_case_days': (v) => v === null || (isPosInt(v) && v <= 3650),
  'biometrics.enabled': (v) => v === false,
  'billing.auto_overage_enabled': (v) => v === false,
};

const grantSql = `SELECT 1 FROM operator_subjects s JOIN operator_settings_scopes p ON p.subject = s.subject
 WHERE s.subject = ? AND p.action = ? AND s.role = 'super_admin' AND s.active = 1 AND s.revoked_at IS NULL
 AND s.mfa_enrolled_at IS NOT NULL AND s.mfa_enrolled_at <= ? AND p.granted_at <= ? AND p.revoked_at IS NULL
 AND ? > CAST(unixepoch('subsec') * 1000 AS INTEGER)`;

async function boundedJson(req) {
  if ((req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json' || !req.body) {
    return null;
  }
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let buf = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return null;
      }
      buf += decoder.decode(value, { stream: true });
    }
    return JSON.parse(buf + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

const present = (row) => ({
  key: row.setting_key,
  revision: row.revision,
  value: JSON.parse(row.value_json),
  actorSubject: row.actor_subject,
  reason: row.reason,
  recordedAt: row.recorded_at,
  locked: LOCKED_KEYS.has(row.setting_key),
});

export async function handleBusinessSettings(request, env, {publicationOnly=false}={}) {
  const url = new URL(request.url);
  if (url.origin !== 'https://operator.internal' || url.pathname !== '/business-settings' || url.search || request.method !== 'POST') {
    return json({ error: 'not_found' }, 404);
  }
  if (env.OPERATOR_BUSINESS_SETTINGS_ENABLED !== 'true' || !/^[A-Za-z0-9_-]{1,128}$/.test(env.OPERATOR_NATIVE_OWNER_ID || '')) {
    return deny();
  }
  if (!env.DB?.batch) return json({ error: 'settings_unavailable' }, 503);

  const b = await boundedJson(request);
  const now = Date.now();
  if (!b || b.subject !== env.OPERATOR_NATIVE_OWNER_ID || !isPosInt(b.issuedAt) || !isPosInt(b.expiresAt) ||
      b.issuedAt > now || b.expiresAt <= now || b.expiresAt - b.issuedAt > 300_000) {
    return deny();
  }

  const kind = b.action;
  if (publicationOnly && (env.APP_ENV === 'development' || (env.APP_ENV === 'production' && env.NATIVE_POLICY_SAVE === 'enabled')) && env.CUSTOMER_POLICY_PUBLICATION === 'enabled' &&
      (kind === 'publishCustomerPolicy' || kind === 'readCustomerPolicy')) {
    return customerSettingsAction(env,b,grantSql,json);
  }
  if (publicationOnly) return deny();
  const baseKeys = ['subject', 'issuedAt', 'expiresAt', 'action'];
  const extra =
    kind === 'list' ? [] :
    kind === 'history' ? ['key'] :
    kind === 'update' ? ['key', 'expectedRevision', 'operation', 'reason', 'value'] :
    null;
  if (extra === null || !shape(b, [...baseKeys, ...extra])) return json({ error: 'invalid_settings_request' }, 400);

  if (kind !== 'list' && !Object.hasOwn(VALIDATORS, b.key)) return json({ error: 'unknown_setting_key' }, 400);

  if (kind === 'update') {
    if (!isPosInt(b.expectedRevision) || b.expectedRevision === Number.MAX_SAFE_INTEGER ||
        !isUuidV4(b.operation) || !REASONS.has(b.reason)) {
      return json({ error: 'invalid_settings_request' }, 400);
    }
    if (LOCKED_KEYS.has(b.key) && b.value !== LOCKED_KEYS.get(b.key)) {
      return deny('setting_locked_by_owner_decision', 403);
    }
    if (!VALIDATORS[b.key](b.value)) return json({ error: 'invalid_setting_value' }, 400);
  }

  const scope = kind === 'update' ? 'settings.edit' : 'settings.read';
  const bind = [b.subject, scope, b.issuedAt, b.issuedAt, b.expiresAt];
  const db = env.DB;

  const audit = db
    .prepare(
      `INSERT INTO operator_audit_log (event_type, actor_subject, target_subject, action, reason, recorded_at)
       SELECT 'authorize_allow', ?, ?, 'dashboard.read', ?, ? WHERE EXISTS (${grantSql})`,
    )
    .bind(b.subject, b.subject, 'business_settings_' + kind, now, ...bind);

  try {
    if (kind !== 'update') {
      const select =
        kind === 'list'
          ? db.prepare(
              `SELECT setting_key, revision, value_json, actor_subject, reason, recorded_at
               FROM operator_business_settings_versions v
               WHERE v.revision = (SELECT MAX(w.revision) FROM operator_business_settings_versions w WHERE w.setting_key = v.setting_key)
                 AND EXISTS (${grantSql})
               ORDER BY setting_key`,
            ).bind(...bind)
          : db.prepare(
              `SELECT setting_key, revision, value_json, actor_subject, reason, recorded_at
               FROM operator_business_settings_versions v
               WHERE v.setting_key = ? AND EXISTS (${grantSql})
               ORDER BY revision DESC LIMIT 50`,
            ).bind(b.key, ...bind);
      const [a, r] = await db.batch([audit, select]);
      if (!a.success || !r.success) return json({ error: 'settings_unavailable' }, 503);
      if (a.meta?.changes !== 1) return deny();
      return json({ settings: r.results.map(present) }, 200);
    }

    const serialized = JSON.stringify(b.value);
    const insert = db
      .prepare(
        `INSERT INTO operator_business_settings_versions (setting_key, revision, value_json, actor_subject, reason, operation, recorded_at)
         SELECT v.setting_key, v.revision + 1, ?, ?, ?, ?, ?
         FROM operator_business_settings_versions v
         WHERE v.setting_key = ? AND v.revision = ?
           AND v.revision = (SELECT MAX(w.revision) FROM operator_business_settings_versions w WHERE w.setting_key = v.setting_key)
           AND NOT EXISTS (SELECT 1 FROM operator_business_settings_versions WHERE operation = ?)
           AND EXISTS (${grantSql})`,
      )
      .bind(serialized, b.subject, b.reason, b.operation, now, b.key, b.expectedRevision, b.operation, ...bind);
    const select = db
      .prepare(
        `SELECT setting_key, revision, value_json, actor_subject, reason, recorded_at
         FROM operator_business_settings_versions
         WHERE operation = ? AND EXISTS (${grantSql})`,
      )
      .bind(b.operation, ...bind);
    const [a, w, r] = await db.batch([audit, insert, select]);
    if (!a.success || !w.success || !r.success) return json({ error: 'settings_unavailable' }, 503);
    if (a.meta?.changes !== 1) return deny();
    const saved = r.results[0];
    if (!saved || saved.actor_subject !== b.subject || saved.setting_key !== b.key ||
        saved.revision !== b.expectedRevision + 1 || saved.reason !== b.reason ||
        saved.value_json !== serialized) {
      return json({ error: 'setting_revision_conflict' }, 409);
    }
    const created = (w.meta?.changes ?? 0) > 0;
    return json({ setting: present(saved), replayed: !created }, created ? 201 : 200);
  } catch {
    return json({ error: 'settings_unavailable' }, 503);
  }
}
