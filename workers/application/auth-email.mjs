const enc = new TextEncoder();
const dec = new TextDecoder();
export const AUTH_MAIL_TTL = 30 * 60;
const RETRIES = [30_000, 180_000, 600_000];
const LEASE_MS = 45_000;
const b64 = value => btoa(String.fromCharCode(...value));
const unb64 = value => Uint8Array.from(atob(value), value => value.charCodeAt(0));

async function getKey(env) {
  const material = env.AUTH_EMAIL_OUTBOX_KEY;
  if (typeof material !== 'string' || material.length < 32) throw new Error('Mail encryption not configured');
  const digest = await crypto.subtle.digest('SHA-256', enc.encode('shubhavele-auth-email:v1:' + material));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const additional = ({id, purpose, expires_at}) => enc.encode(JSON.stringify([id, purpose, expires_at]));

export async function enqueueAuthEmail(env, purpose, data, now = Date.now()) {
  const link = new URL(data.url);
  const origin = new URL(env.APP_ORIGIN).origin;
  if (link.origin !== origin || !link.pathname.startsWith('/api/auth/')) throw new Error('Unexpected email link');
  const row = { id: crypto.randomUUID(), purpose, expires_at: now + AUTH_MAIL_TTL * 1000 - 10_000 };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getKey(env);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: additional(row) },
    key, enc.encode(JSON.stringify({ email: data.user.email, url: link.href })));
  await env.DB.prepare(`INSERT INTO auth_email_outbox
    (id,purpose,ciphertext,iv,state,created_at,expires_at,next_attempt_at) VALUES(?,?,?,?,'queued',?,?,?)`)
    .bind(row.id, purpose, b64(new Uint8Array(sealed)), b64(iv), now, row.expires_at, now).run();
  return row.id;
}
export async function readAuthEmail(env, row) {
  const key = await getKey(env);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv), additionalData: additional(row) },
    key, unb64(row.ciphertext));
  return JSON.parse(dec.decode(clear));
}

// RFC 9110 §10.2.3: Retry-After is either whole seconds or an HTTP date.
// No provider delay may revive an expiring link. Cap before writing to D1.
function retryAfterAt(value, receivedAt, expiresAt) {
  if (!value) return 0;
  const header = value.trim();
  if (/^\d+$/.test(header)) return Math.min(expiresAt, receivedAt + Number(header) * 1000);
  const imf = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
  const old = /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{2})-([A-Z][a-z]{2})-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(header);
  const ctime = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) [A-Z][a-z]{2} [ \d]\d \d{2}:\d{2}:\d{2} \d{4}$/;
  let at;
  if (old) {
    // An obsolete two-digit year can be up to 50 years ahead of receipt.
    const horizon = new Date(receivedAt);
    horizon.setUTCFullYear(horizon.getUTCFullYear() + 50);
    let year = Math.floor(horizon.getUTCFullYear() / 100) * 100 + Number(old[3]);
    const parse = year => Date.parse(old[1] + ' ' + old[2] + ' ' + year + ' ' + old[4] + ' GMT');
    at = parse(year);
    if (at > horizon.getTime()) at = parse(year - 100);
  } else if (imf.test(header)) at = Date.parse(header);
  else if (ctime.test(header)) at = Date.parse(header + ' GMT');
  else return 0;
  return Number.isFinite(at) ? Math.min(expiresAt, at) : 0;
}

async function send(env, row, fetcher, testNow) {
  const { url, email } = await readAuthEmail(env, row);
  const action = row.purpose === 'reset' ? 'Reset your password' : 'Verify your email';
  try {
    const resp = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + env.RESEND_API_KEY,
        'content-type': 'application/json',
        'idempotency-key': 'shubhavele-auth/' + row.id,
      },
      body: JSON.stringify({
        from: env.AUTH_FROM,
        to: [email],
        subject: action + ' | Shubhavele',
        text: action + ' using this link:\n\n' + url + '\n\nIf you did not request this, ignore this email.',
      }),
      signal: AbortSignal.timeout(9_000),
      // Never forward the sending credential on redirects. A 3xx response
      // is treated as a provider failure below. Manual works on our pinned runtime.
      redirect: 'manual',
    });
    const code = resp.status;
    // Provider response bodies are not logged or persisted; they can contain PII.
    await resp.body?.cancel().catch(() => {});
    if (resp.ok) return { status: 'sent' };
    return {
      status: code === 429 || code === 408 || code === 409 || code >= 500 ? 'queued' : 'dead',
      reason: code === 429 ? 'provider_quota_or_limit' : 'provider_http_' + code,
      retryAt: retryAfterAt(resp.headers.get('retry-after'), testNow ?? Date.now(), row.expires_at),
    };
  } catch {
    return { status: 'queued', reason: 'provider_unreachable' };
  }
}

export async function processAuthEmail(env, id, options = {}) {
  // Capture is only available in explicit loopback testing; never call providers.
  if (env.AUTH_LOCAL_DEV === 'true' && env.AUTH_EMAIL_MODE === 'capture' &&
      /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(env.APP_ORIGIN).hostname)) return 'captured';
  const now = options.now ?? Date.now();
  const claimed = await env.DB.prepare(`
    UPDATE auth_email_outbox SET state='sending',attempts=attempts+1,lease_until=?
    WHERE id=? AND expires_at>? AND attempts<4 AND (
      (state='queued' AND next_attempt_at<=?) OR (state='sending' AND lease_until<=?)
    ) RETURNING *
  `).bind(now + LEASE_MS, id, now + 10_000, now, now).first();
  if (!claimed) return 'not_claimed';
  let outcome;
  try {
    if (Date.now() >= claimed.expires_at - 10_000 && options.now === undefined) outcome = {status:'dead', reason:'expired'};
    else outcome = await send(env, claimed, options.fetcher || fetch, options.now);
  } catch { outcome = {status:'dead', reason:'payload_unavailable'}; }
  const next = Math.max(now + (RETRIES[claimed.attempts - 1] ?? 0), outcome.retryAt ?? 0);
  const retry = outcome.status === 'queued' && claimed.attempts <= RETRIES.length && next < claimed.expires_at - 10_000;
  await env.DB.prepare(`
    UPDATE auth_email_outbox SET state=?,next_attempt_at=?,lease_until=NULL,error_code=?,
      ciphertext=CASE WHEN ? THEN ciphertext ELSE NULL END,
      iv=CASE WHEN ? THEN iv ELSE NULL END
    WHERE id=? AND state='sending' AND attempts=?
  `).bind(retry ? 'queued' : outcome.status === 'sent' ? 'sent' : 'dead', next,
    outcome.reason ?? null, retry ? 1 : 0, retry ? 1 : 0, id, claimed.attempts).run();
  return retry ? 'queued' : outcome.status === 'sent' ? 'sent' : 'dead';
}

export async function drainAuthEmail(env, now = Date.now()) {
  await env.DB.prepare(`
    UPDATE auth_email_outbox SET state='dead',ciphertext=NULL,iv=NULL,lease_until=NULL,error_code='expired_or_exhausted'
    WHERE id IN (SELECT id FROM auth_email_outbox WHERE state IN ('queued','sending') AND
    (expires_at<=? OR (attempts>=4 AND lease_until<=?)) LIMIT 20)
  `).bind(now, now).run();
  await env.DB.prepare(`
    DELETE FROM auth_email_outbox WHERE id IN (
      SELECT id FROM auth_email_outbox WHERE expires_at<? AND state IN ('sent','dead') LIMIT 100
    )
  `).bind(now - 24 * 60 * 60 * 1000).run();
  // Keep each scheduled invocation bounded; size against real inbox and CPU metrics.
  const due = await env.DB.prepare(`
    SELECT id FROM auth_email_outbox WHERE expires_at>? AND attempts<4 AND
       ((state='queued' AND next_attempt_at<=?) OR (state='sending' AND lease_until<=?))
    ORDER BY next_attempt_at LIMIT 4
  `).bind(now + 10_000, now, now).all();
  for (const row of due.results) await processAuthEmail(env, row.id);
}
