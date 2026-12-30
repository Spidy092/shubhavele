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

      // Service-binding only. The trusted application resolves the real Better Auth proof on each request.
      // No cookie, code, reusable grant, or browser-supplied identity is accepted by this adapter.
      if (request.method === 'POST' && url.pathname === '/authorize-native-dashboard') {
        if (env.OPERATOR_NATIVE_DASHBOARD_ENABLED !== 'true' ||
            !/^[A-Za-z0-9_-]{1,128}$/.test(env.OPERATOR_NATIVE_OWNER_ID || '')) {
          return json({ error: 'operator_access_required' }, 403);
        }
        const body = await readJson(request);
        const { subject, issuedAt, expiresAt } = body || {};
        if (subject !== env.OPERATOR_NATIVE_OWNER_ID || !Number.isSafeInteger(issuedAt) ||
            !Number.isSafeInteger(expiresAt) || issuedAt > now || expiresAt <= now || expiresAt - issuedAt > 5 * 60_000) {
          return json({ error: 'operator_access_required' }, 403);
        }
        try {
          // Scope and active subject are evaluated atomically by the same statement that records permission.
          const result = await env.DB.prepare(`
            INSERT INTO operator_audit_log(event_type,actor_subject,target_subject,action,reason,recorded_at)
            SELECT 'authorize_allow',s.subject,s.subject,'dashboard.read','native_owner_proof_verified',?
            FROM operator_subjects s JOIN operator_native_dashboard_scopes p ON p.subject=s.subject
            WHERE s.subject=? AND s.role='super_admin' AND s.active=1 AND s.revoked_at IS NULL
              AND s.mfa_enrolled_at IS NOT NULL AND s.mfa_enrolled_at<=? AND p.granted_at<=?
              AND p.revoked_at IS NULL
          `).bind(now,subject,issuedAt,issuedAt).run();
          if (!result.success) return json({ error: 'operator_audit_unavailable' }, 503);
          if (result.meta?.changes !== 1) {
            await audit(env.DB,'authorize_deny',subject,subject,'dashboard.read','native_owner_scope_unavailable',now);
            return json({ error: 'operator_access_required' }, 403);
          }
          return json({ subject, action: 'dashboard.read', expiresAt }, 200);
        } catch {
          return json({ error: 'operator_audit_unavailable' }, 503);
        }
      }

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
        try {
          const rows = await env.DB
            .prepare('SELECT id, event_type, actor_subject, target_subject, action, reason, recorded_at FROM operator_audit_log ORDER BY id DESC LIMIT 100')
            .all();
          // A failed or missing read is not an observed empty audit history.
          if (rows?.success !== true || !Array.isArray(rows.results)) {
            return json({ error: 'operator_audit_unavailable' }, 503);
          }
          return json({ events: rows.results }, 200);
        } catch {
          return json({ error: 'operator_audit_unavailable' }, 503);
        }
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
