// Local CLI helper (out-of-band, zero network calls) to encrypt a Base32 TOTP
// secret for operator_mfa_state using the same AES-256-GCM format as index.mjs.
//
// Usage:
//   OPERATOR_TOTP_KEY="<base64-32-bytes>" node workers/operator-access/encrypt-totp-secret.mjs
//   (reads Base32 secret from stdin; prints only the encrypted v1:... value)
import { encryptTotpSecret } from './totp.mjs';

const keyB64 = process.env.OPERATOR_TOTP_KEY;
if (!keyB64) {
  console.error('Set OPERATOR_TOTP_KEY (base64-encoded 32 random bytes).');
  process.exit(1);
}
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const secret = Buffer.concat(chunks).toString('utf8').trim();
if (!secret) {
  console.error('Provide Base32 TOTP secret via stdin (never pass secrets as CLI arguments).');
  process.exit(1);
}
const encrypted = await encryptTotpSecret(secret, keyB64);
console.log(encrypted);
