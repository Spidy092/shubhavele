// Zero-dependency Web Crypto RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30s step)
// and AES-256-GCM secret-at-rest helper for shubhavele-live-operator-access.
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_STEP_SECONDS = 30;
export const TOTP_MAX_SKEW_STEPS = 1;
export const TOTP_GRANT_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const MFA_MAX_FAILURES = 5;
export const MFA_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s=-]+/g, '');
  if (!clean.length) throw new Error('empty_base32');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('invalid_base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function importAesKey(keyB64) {
  if (typeof keyB64 !== 'string' || !keyB64.length) return null;
  let raw;
  try {
    raw = base64ToBytes(keyB64);
  } catch {
    return null;
  }
  if (raw.byteLength !== 32) return null;
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptTotpSecret(base32Secret, keyB64) {
  const key = await importAesKey(keyB64);
  if (!key) throw new Error('totp_key_unavailable');
  // Validate before encrypting so corrupt secrets are never persisted.
  base32Decode(base32Secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pt = new TextEncoder().encode(base32Secret.toUpperCase().replace(/[\s=]+/g, ''));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt));
  return `v1:${bytesToBase64(iv)}:${bytesToBase64(ct)}`;
}

export async function decryptTotpSecret(encoded, keyB64) {
  const key = await importAesKey(keyB64);
  if (!key || typeof encoded !== 'string') return null;
  const parts = encoded.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const iv = base64ToBytes(parts[1]);
    const ct = base64ToBytes(parts[2]);
    if (iv.byteLength !== 12 || ct.byteLength < 16) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

export async function computeTotpCode(secretBytes, stepCounter) {
  const counter = new Uint8Array(8);
  let n = BigInt(stepCounter);
  for (let i = 7; i >= 0; i--) {
    counter[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  const hmacKey = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, counter));
  const offset = sig[sig.length - 1] & 0x0f;
  const binCode =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

/**
 * Verifies a 6-digit RFC 6238 TOTP code with constant-time comparison and replay prevention.
 * Returns { valid: true, step } or { valid: false, reason }.
 */
export async function verifyTotpCode(base32Secret, code, nowMs, lastUsedStep = null) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return { valid: false, reason: 'invalid_code_format' };
  }
  let secretBytes;
  try {
    secretBytes = base32Decode(base32Secret);
  } catch {
    return { valid: false, reason: 'secret_corrupt' };
  }
  const currentStep = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
  for (let delta = -TOTP_MAX_SKEW_STEPS; delta <= TOTP_MAX_SKEW_STEPS; delta++) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expected = await computeTotpCode(secretBytes, step);
    if (constantTimeEqual(expected, code)) {
      if (lastUsedStep !== null && lastUsedStep !== undefined && step <= Number(lastUsedStep)) {
        return { valid: false, reason: 'code_replayed' };
      }
      return { valid: true, step };
    }
  }
  return { valid: false, reason: 'code_mismatch' };
}
