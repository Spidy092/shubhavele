const encoder = new TextEncoder();
const bytesToHex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
const ipWindow = 600;
// Security controls rather than commercial entitlement or traffic forecasts.
export const AUTH_LIMITS = Object.freeze({
  'sign-up/email': [12, 3],
  'sign-in/email': [30, 10],
  'two-factor/enable': [5, 0],
  'two-factor/verify-totp': [15, 0],
  'sign-in/social': [20, 0],
  'link-social': [12, 3],
  'request-password-reset': [12, 3],
  'reset-password': [15, 0],
  'change-password': [12, 5],
  'send-verification-email': [12, 3],
  'sign-out': [30, 0],
  'callback/google': [30, 0],
  'verify-email': [30, 0],
  'reset-password/token': [30, 0],
});

async function keyFor(secret, kind, input, start) {
  const hmac = await crypto.subtle.importKey('raw', encoder.encode(secret), {
    name: 'HMAC', hash: 'SHA-256',
  }, false, ['sign']);
  return bytesToHex(new Uint8Array(await crypto.subtle.sign(
    'HMAC', hmac, encoder.encode(JSON.stringify(['shubhavele-auth-rate-v1', kind, input, start])),
  )));
}

// The unique window key + guarded upsert is a single D1 statement; rejected
// requests stop incrementing the counter, including when several isolates race.
export async function consumeAuthLimit(db, secret, kind, input, limit, now = Date.now()) {
  const window = ipWindow * 1000;
  const start = now - (now % window);
  const key = await keyFor(secret, kind, input, start);
  const row = await db.prepare(`
    INSERT INTO auth_rate_windows(key, count, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count < ?
    RETURNING count
  `).bind(key, start + window, limit).first();
  return { allowed: Boolean(row), retryAfter: Math.ceil((start + window - now) / 1000) };
}

export function routeFor(url, method) {
  const path = url.pathname.slice('/api/auth/'.length);
  if (!url.pathname.startsWith('/api/auth/')) return null;
  if (method === 'GET' && /^reset-password\/[a-zA-Z0-9]{1,128}$/.test(path)) return 'reset-password/token';
  if (method === 'GET' && ['callback/google','verify-email','verification-help','get-session','error'].includes(path)) return path;
  if (method === 'POST' && Object.hasOwn(AUTH_LIMITS, path) && !['callback/google','verify-email','reset-password/token'].includes(path)) return path;
  return null;
}

export async function readAuthJson(request, max = 16_384) {
  const type = request.headers.get('content-type')?.split(';')[0].toLowerCase();
  if (type !== 'application/json') throw new RangeError('Expected JSON');
  if (Number(request.headers.get('content-length') || 0) > max) throw new RangeError('Too large');
  if (!request.body) throw new RangeError('Missing body');
  const reader = request.body.getReader();
  const chunks = [];
  let len = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      len += value.length;
      if (len > max) {
        await reader.cancel();
        throw new RangeError('Too large');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(len);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const value = JSON.parse(new TextDecoder().decode(bytes));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RangeError('Expected an object');
  return value;
}

export function clientIp(request, local) {
  const value = request.headers.get('cf-connecting-ip');
  return value && /^[0-9a-fA-F:.]{1,64}$/.test(value) ? value : local ? '127.0.0.1' : null;
}

export async function pruneAuthLimits(db, now = Date.now()) {
  await db.prepare('DELETE FROM auth_rate_windows WHERE key IN (SELECT key FROM auth_rate_windows WHERE expires_at <= ? LIMIT 100)').bind(now).run();
}
