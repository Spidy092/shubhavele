// Dedicated private OPERATOR_ACCESS Worker (service-binding only; workers_dev = false).
// No default operators, passwords, or open enrollment endpoints exist.
import {
  MFA_LOCKOUT_MS,
  MFA_MAX_FAILURES,
  TOTP_GRANT_TTL_MS,
  decryptTotpSecret,
  verifyTotpCode,
} from './totp.mjs';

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
  return db
    .prepare('INSERT INTO operator_audit_log (event_type, actor_subject, target_subject, action, reason, recorded_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(eventType, actorSubject ?? null, targetSubject ?? null, action ?? null, String(reason).slice(0, 120), now);
}

async function audit(...args) {
  try {
    const result = await auditStatement(...args).run();
    return result.success === true;
  } catch {
    return false;
  }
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
        if (!(await audit(env.DB, 'authorize_allow', subject, subject, action, 'grant_verified', now))) {
          return json({ error: 'operator_audit_unavailable' }, 503);
        }
        return json({ subject, action, mfaVerified: true, expiresAt: Number(grant.expires_at) }, 200);
      }

      if (request.method === 'POST' && url.pathname === '/mfa/verify') {
        if (!env.OPERATOR_TOTP_KEY) return json({ error: 'mfa_not_configured' }, 503);
        const body = await readJson(request);
        const subject = typeof body?.subject === 'string' && body.subject.length > 0 && body.subject.length <= 128 ? body.subject : null;
        const code = typeof body?.code === 'string' ? body.code.trim() : '';
        if (!subject || !sessionDigest) {
          return json({ error: 'mfa_verification_failed' }, 403);
        }

        const row = await env.DB.prepare(
          `SELECT s.subject, s.active, s.mfa_enrolled_at, s.revoked_at,
                  m.totp_secret_enc, m.last_totp_step, m.failed_attempts, m.locked_until
           FROM operator_subjects s
           JOIN operator_mfa_state m ON m.subject = s.subject
           WHERE s.subject = ? AND s.active = 1 AND s.revoked_at IS NULL AND s.mfa_enrolled_at IS NOT NULL`,
        )
          .bind(subject)
          .first();

        if (!row) {
          await audit(env.DB, 'authorize_deny', subject, subject, 'dashboard.read', 'mfa_subject_unavailable', now);
          return json({ error: 'mfa_verification_failed' }, 403);
        }
        if (row.locked_until && Number(row.locked_until) > now) {
          await audit(env.DB, 'authorize_deny', subject, subject, 'dashboard.read', 'mfa_locked_out', now);
          return json({ error: 'mfa_locked_out' }, 429);
        }

        const secret = await decryptTotpSecret(row.totp_secret_enc, env.OPERATOR_TOTP_KEY);
        if (!secret) {
          await audit(env.DB, 'authorize_deny', subject, subject, 'dashboard.read', 'mfa_secret_unavailable', now);
          return json({ error: 'mfa_not_configured' }, 503);
        }

        const check = await verifyTotpCode(secret, code, now, row.last_totp_step);
        if (!check.valid) {
          const nextFailures = Number(row.failed_attempts || 0) + 1;
          const lockedUntil = nextFailures >= MFA_MAX_FAILURES ? now + MFA_LOCKOUT_MS : null;
          await env.DB.prepare(
            'UPDATE operator_mfa_state SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE subject = ?',
          )
            .bind(nextFailures, lockedUntil, now, subject)
            .run();
          await audit(
            env.DB,
            'authorize_deny',
            subject,
            subject,
            'dashboard.read',
            lockedUntil ? 'mfa_locked_out' : check.reason === 'code_replayed' ? 'mfa_totp_replayed' : 'mfa_totp_invalid',
            now,
          );
          return json({ error: lockedUntil ? 'mfa_locked_out' : 'mfa_verification_failed' }, lockedUntil ? 429 : 403);
        }

        const scopes = await env.DB.prepare(
          'SELECT action FROM operator_subject_scopes WHERE subject = ? ORDER BY action',
        )
          .bind(subject)
          .all();
        const actions = scopes.results.map((r) => r.action).filter((a) => ALLOWED_ACTIONS.has(a));
        if (!actions.length) {
          await audit(env.DB, 'authorize_deny', subject, subject, 'dashboard.read', 'mfa_no_scopes_assigned', now);
          return json({ error: 'mfa_verification_failed' }, 403);
        }

        // Atomic CAS on last_totp_step prevents concurrent replay of the same 6-digit code.
        const cas = await env.DB.prepare(
          `UPDATE operator_mfa_state
           SET last_totp_step = ?, failed_attempts = 0, locked_until = NULL, updated_at = ?
           WHERE subject = ? AND (last_totp_step IS NULL OR last_totp_step < ?)`,
        )
          .bind(check.step, now, subject, check.step)
          .run();
        if ((cas.meta?.changes ?? 0) !== 1) {
          await audit(env.DB, 'authorize_deny', subject, subject, 'dashboard.read', 'mfa_totp_replayed', now);
          return json({ error: 'mfa_verification_failed' }, 403);
        }

        // Commit minted grants and allow audit record atomically; fail closed with 503 if audit fails.
        const expiresAt = now + TOTP_GRANT_TTL_MS;
        const stmts = actions.map((action) =>
          env.DB.prepare(
            `INSERT INTO operator_grants (id, subject, action, session_digest, mfa_verified, issued_by, issued_at, expires_at, revoked)
             VALUES (?, ?, ?, ?, 1, 'totp_mfa', ?, ?, 0)
             ON CONFLICT (subject, action, session_digest)
             DO UPDATE SET mfa_verified = 1, issued_by = 'totp_mfa', issued_at = excluded.issued_at, expires_at = excluded.expires_at, revoked = 0`,
          ).bind(crypto.randomUUID(), subject, action, sessionDigest, now, expiresAt),
        );
        stmts.push(auditStatement(env.DB, 'authorize_allow', subject, subject, actions[0], 'mfa_totp_verified', now));
        try {
          await env.DB.batch(stmts);
        } catch {
          return json({ error: 'operator_audit_unavailable' }, 503);
        }
        return json({ verified: true, actions, expiresAt }, 200);
      }

      if (request.method === 'POST' && url.pathname === '/mfa/lock') {
        const body = await readJson(request);
        const subject = typeof body?.subject === 'string' && body.subject.length > 0 && body.subject.length <= 128 ? body.subject : null;
        if (!subject || !sessionDigest) return json({ locked: false }, 200);
        try {
          await env.DB.batch([
            env.DB.prepare('UPDATE operator_grants SET revoked = 1 WHERE subject = ? AND session_digest = ? AND revoked = 0').bind(subject, sessionDigest),
            auditStatement(env.DB, 'grant_revoked', subject, subject, null, 'mfa_session_locked', now),
          ]);
        } catch {
          return json({ error: 'operator_change_not_committed' }, 503);
        }
        return json({ locked: true }, 200);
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
        try {
          await env.DB.batch(stmts);
        } catch {
          return json({ error: 'operator_change_not_committed' }, 503);
        }
        return json({ revoked: true, target, subjectDeactivated: revokeSubject }, 200);
      }

      return json({ error: 'not_found' }, 404);
    },
  };
}

export default createOperatorAccessWorker();
