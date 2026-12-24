// Dedicated private OPERATOR_ACCESS Worker (service-binding only; workers_dev = false).
// No default operators, passwords, or open enrollment endpoints exist.
const INTERNAL_HOST = 'operator.internal';
const ALLOWED_ACTIONS = new Set(['dashboard.read', 'customer.read', 'audit.read', 'studio.manage', 'operator.revoke']);
const MAX_BODY_BYTES = 4096;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function extractSessionCookie(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (val && (name === '__Secure-better-auth.session_token' || name === 'better-auth.session_token')) {
      return val;
    }
  }
  return null;
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function auditStatement(db, eventType, actorSubject, targetSubject, action, reason, now) {
  return db.prepare('INSERT INTO operator_audit_log (event_type, actor_subject, target_subject, action, reason, recorded_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(eventType, actorSubject ?? null, targetSubject ?? null, action ?? null, String(reason).slice(0, 120), now);
}
async function audit(...args) {
  try {
    const result = await auditStatement(...args).run();
    return result.success === true;
  } catch { return false; }
}

async function verifyGrant(db, { subject, action, sessionDigest, now }) {
  const row = await db
    .prepare(
      `SELECT g.id, g.expires_at, g.mfa_verified, s.active, s.mfa_enrolled_at, s.revoked_at
       FROM operator_grants g
       JOIN operator_subjects s ON s.subject = g.subject
       WHERE g.subject = ? AND g.action = ? AND g.session_digest = ?
         AND g.revoked = 0 AND g.mfa_verified = 1 AND g.issued_at <= ? AND g.expires_at > ?
         AND s.active = 1 AND s.revoked_at IS NULL AND s.mfa_enrolled_at <= g.issued_at`,
    )
    .bind(subject, action, sessionDigest, now, now)
    .first();
  return row ?? null;
}

export function createOperatorAccessWorker({ nowFn = () => Date.now() } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.protocol !== 'https:' || url.hostname !== INTERNAL_HOST) {
        return json({ error: 'not_found' }, 404);
      }
      if (!env?.DB) return json({ error: 'operator_db_unavailable' }, 503);

      const now = nowFn();
      const rawToken = extractSessionCookie(request.headers.get('cookie'));
      const sessionDigest = rawToken ? await sha256Hex(rawToken) : null;

      if (request.method === 'POST' && url.pathname === '/authorize') {
        const body = await readJson(request);
        const subject = typeof body?.subject === 'string' && body.subject.length > 0 && body.subject.length <= 128 ? body.subject : null;
        const action = typeof body?.action === 'string' && ALLOWED_ACTIONS.has(body.action) ? body.action : null;
        if (!subject || !action || !sessionDigest) {
          await audit(env.DB, 'authorize_deny', subject, subject, action, 'missing_session_or_invalid_request', now);
          return json({ error: 'operator_access_required' }, 403);
        }
        const grant = await verifyGrant(env.DB, { subject, action, sessionDigest, now });
        if (!grant) {
          await audit(env.DB, 'authorize_deny', subject, subject, action, 'grant_missing_expired_revoked_or_no_mfa', now);
          return json({ error: 'operator_access_required' }, 403);
        }
        if (!await audit(env.DB, 'authorize_allow', subject, subject, action, 'grant_verified', now)) {
          return json({ error: 'operator_audit_unavailable' }, 503);
        }
        return json({ subject, action, mfaVerified: true, expiresAt: Number(grant.expires_at) }, 200);
      }

      if (request.method === 'GET' && url.pathname === '/audit') {
        const subject = url.searchParams.get('subject');
        if (!subject || !sessionDigest) return json({ error: 'operator_access_required' }, 403);
        const grant = await verifyGrant(env.DB, { subject, action: 'audit.read', sessionDigest, now });
        if (!grant) {
          await audit(env.DB, 'authorize_deny', subject, null, 'audit.read', 'audit_access_denied', now);
          return json({ error: 'operator_access_required' }, 403);
        }
        const rows = await env.DB
          .prepare('SELECT id, event_type, actor_subject, target_subject, action, reason, recorded_at FROM operator_audit_log ORDER BY id DESC LIMIT 100')
          .all();
        return json({ events: rows.results }, 200);
      }

      if (request.method === 'POST' && url.pathname === '/revoke') {
        const body = await readJson(request);
        const actor = typeof body?.actor === 'string' ? body.actor : null;
        const target = typeof body?.target === 'string' ? body.target : null;
        const revokeSubject = body?.revokeSubject === true;
        const reason = typeof body?.reason === 'string' && body.reason.trim().length >= 3 ? body.reason.trim().slice(0, 120) : 'operator_revocation';
        if (!actor || !target || !sessionDigest) return json({ error: 'operator_access_required' }, 403);
        const grant = await verifyGrant(env.DB, { subject: actor, action: 'operator.revoke', sessionDigest, now });
        if (!grant) {
          await audit(env.DB, 'authorize_deny', actor, target, 'operator.revoke', 'revoke_denied', now);
          return json({ error: 'operator_access_required' }, 403);
        }
        const stmts = [
          env.DB.prepare('UPDATE operator_grants SET revoked = 1 WHERE subject = ? AND revoked = 0').bind(target),
        ];
        if (revokeSubject) {
          stmts.push(env.DB.prepare('UPDATE operator_subjects SET active = 0, revoked_at = ? WHERE subject = ?').bind(now, target));
        }
        stmts.push(auditStatement(env.DB, revokeSubject ? 'subject_revoked' : 'grant_revoked', actor, target, 'operator.revoke', reason, now));
        try { await env.DB.batch(stmts); }
        catch { return json({ error: 'operator_change_not_committed' }, 503); }
        return json({ revoked: true, target, subjectDeactivated: revokeSubject }, 200);
      }

      return json({ error: 'not_found' }, 404);
    },
  };
}

export default createOperatorAccessWorker();
