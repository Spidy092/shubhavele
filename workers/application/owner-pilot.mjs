// Pilot identity is one exact mailbox. Do not infer aliases or allowlists from DNS.
export function canonicalPilotEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ||
      email.includes('..')) return null;
  const [local, domain] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') ||
      domain.split('.').some(s => s.length > 63 || s.startsWith('-') || s.endsWith('-'))) return null;
  return email;
}
export function pilotRequested(env) {
  return env.AUTH_ACCESS_MODE === 'owner-pilot';
}
export function pilotOwner(env) {
  return pilotRequested(env) && env.APP_ENV === 'staging'
    ? canonicalPilotEmail(env.AUTH_PILOT_OWNER_EMAIL) : null;
}
export function isPilotOwner(owner, value) {
  return Boolean(owner && canonicalPilotEmail(value) === owner);
}
export function verifiedPilotUser(owner, user) {
  return user?.emailVerified === true && isPilotOwner(owner, user.email);
}
export function senderIsPilotMailbox(value) {
  return typeof value === 'string' && /^verify@shubhavele\.life$/i.test(value.trim());
}
export const OWNER_BOOTSTRAP_HEADER = 'x-shubhavele-owner-bootstrap';
const bootstrapFormat = /^[A-Za-z0-9_-]{43}$/;
const bootstrapEncoding = new TextEncoder();

// The operator installs a one-use 32-byte random base64url Worker secret.
// It never appears in the studio UI, URL, auth library input, or email.
export function allowsOwnerBootstrap(configured, supplied) {
  return typeof configured === 'string' && bootstrapFormat.test(configured) &&
    typeof supplied === 'string' && bootstrapFormat.test(supplied) &&
    crypto.subtle.timingSafeEqual(bootstrapEncoding.encode(configured), bootstrapEncoding.encode(supplied));
}
export function pilotPausesRoute(path) {
  return path === '/api/webhooks/cashfree' || path.startsWith('/share-preview/') ||
    path.startsWith('/api/orders/') ||
    /^\/api\/invitations\/[^/]+\/(previews|orders|publish|unpublish)(?:\/|$)/.test(path);
}
