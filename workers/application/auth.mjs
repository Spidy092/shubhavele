import { betterAuth } from 'better-auth';
import { pilotRequested, pilotOwner, isPilotOwner, verifiedPilotUser, senderIsPilotMailbox, OWNER_BOOTSTRAP_HEADER, allowsOwnerBootstrap } from './owner-pilot.mjs';
import { AUTH_LIMITS, clientIp, consumeAuthLimit, pruneAuthLimits, readAuthJson, routeFor } from './auth-security.mjs';
import { AUTH_MAIL_TTL, drainAuthEmail, enqueueAuthEmail, processAuthEmail } from './auth-email.mjs';

const sameOriginRedirects = ['callbackURL','errorCallbackURL','newUserCallbackURL','redirectTo'];
const oauthRoutes = new Set(['sign-in/social','link-social','callback/google']);
const pilotAddressRoutes = new Set(['sign-up/email','sign-in/email','send-verification-email','request-password-reset']);
const pilotPrivateRoutes = new Set(['get-session','change-password']);
const passwordRoutes = new Set([
  'sign-up/email','sign-in/email','send-verification-email','verify-email',
  'request-password-reset','reset-password/token','reset-password','change-password',
]);

function settings(env) {
  let origin;
  try {
    if (!env.APP_ORIGIN) return null;
    const url = new URL(env.APP_ORIGIN);
    if (url.origin !== env.APP_ORIGIN.replace(/\/$/, '')) return null;
    const local = env.AUTH_LOCAL_DEV === 'true' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
    origin = { local, origin: url.origin, secure: url.protocol === 'https:' };
  } catch { return null; }
  if (!env.DB || typeof env.BETTER_AUTH_SECRET !== 'string' || env.BETTER_AUTH_SECRET.length < 32) return null;
  if (!['development', 'staging', 'production'].includes(env.APP_ENV)) return null;
  if (env.APP_ENV === 'production' && (origin.local || env.AUTH_PRODUCTION_APPROVED !== 'true')) return null;
  const pilot = pilotRequested(env);
  const owner = pilotOwner(env);
  // Remote auth stays off unless a single owner and explicit staging mode are configured.
  if ((!origin.local || pilot) && !owner) return null;
  const capture = !pilot && origin.local && env.APP_ENV === 'development' && env.AUTH_EMAIL_MODE === 'capture';
  return {
    ...origin, pilot, owner,
    password: (capture || (Boolean(env.RESEND_API_KEY) && (pilot ? senderIsPilotMailbox(env.AUTH_FROM) : Boolean(env.AUTH_FROM)))) &&
      typeof env.AUTH_EMAIL_OUTBOX_KEY === 'string' && env.AUTH_EMAIL_OUTBOX_KEY.length >= 32,
    google: !pilot && Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  };
}

export function isAuthoritativeGoogleEmail(profile) {
  if (profile?.email_verified !== true || typeof profile.email !== 'string') return false;
  const domain = profile.email.trim().toLowerCase().split('@')[1];
  // Google is authoritative for Gmail or a Workspace identity with a verified hd claim.
  return domain === 'gmail.com' || (typeof profile.hd === 'string' && profile.hd.trim().length > 0);
}

const noProviderTokens = async data => ({
  data: {
    ...data, accessToken: null, refreshToken: null, idToken: null,
    accessTokenExpiresAt: null, refreshTokenExpiresAt: null,
  },
});

function createAuth(env, cfg, workerContext, allowPilotEnrollment = false) {
  const queue = purpose => async data => {
    // A durable queued row exists before the request succeeds. Prompt retries don't
    // reveal whether a known mailbox is registered. At most one provider send
    // per idempotency key, even after a lost provider response.
    if (cfg.pilot && !isPilotOwner(cfg.owner, data.user?.email)) return;
    const id = await enqueueAuthEmail(env, purpose, data);
    if (workerContext?.waitUntil) workerContext.waitUntil(processAuthEmail(env, id).catch(() => {}));
  };
  return betterAuth({
    appName: 'Shubhavele',
    secret: env.BETTER_AUTH_SECRET,
    baseURL: cfg.origin,
    basePath: '/api/auth',
    trustedOrigins: [cfg.origin],
    database: env.DB,
    // All exposed mutating library routes and scoped direct calls are limited here
    // before Better Auth. No ephemeral in-memory rate limiter runs alongside D1.
    rateLimit: { enabled: false },
    logger: { disabled: true },
    onAPIError: { errorURL: cfg.origin + '/app/', throw: true },
    advanced: {
      useSecureCookies: cfg.secure,
      crossSubDomainCookies: { enabled: false },
      defaultCookieAttributes: { httpOnly: true, secure: cfg.secure, sameSite: 'lax', path: '/' },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
    session: { cookieCache: { enabled: false }, expiresIn: 7 * 86_400, updateAge: 86_400 },
    emailAndPassword: {
      enabled: cfg.password,
      disableSignUp: cfg.pilot && !allowPilotEnrollment,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: AUTH_MAIL_TTL,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: cfg.password ? queue('reset') : undefined,
    },
    emailVerification: {
      expiresIn: AUTH_MAIL_TTL,
      sendOnSignUp: cfg.password,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      sendVerificationEmail: cfg.password ? queue('verify') : undefined,
    },
    socialProviders: cfg.google ? {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        disableImplicitSignUp: false,
        mapProfileToUser: profile => ({ emailVerified: isAuthoritativeGoogleEmail(profile), image: null }),
      },
    } : {},
    account: {
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        requireLocalEmailVerified: true,
        trustedProviders: [],
        allowDifferentEmails: false,
        updateUserInfoOnLink: false,
      },
      storeAccountCookie: false,
    },
    databaseHooks: {
      account: { create: { before: noProviderTokens }, update: { before: noProviderTokens } },
      ...(cfg.pilot ? {
        user: { create: { before: async user => allowPilotEnrollment && isPilotOwner(cfg.owner, user.email) ? {data:user} : false } },
        session: { create: { before: async session => {
          const user = await env.DB.prepare('SELECT email, emailVerified FROM "user" WHERE id = ?')
            .bind(session.userId).first();
          return user && (user.emailVerified === 1 || user.emailVerified === true) &&
            isPilotOwner(cfg.owner, user.email) ? {data:session} : false;
        } } },
      } : {}),
    },
  });
}

const secureHeaders = headers => {
  headers.set('cache-control', 'private, no-store, max-age=0');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('x-content-type-options', 'nosniff');
  return headers;
};
function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status, headers: secureHeaders(new Headers({ 'content-type':'application/json; charset=utf-8', ...extra })),
  });
}
async function copyAuthResponse(response) {
  // Explicitly preserve the multiple OAuth/session cookies Better Auth may set.
  const headers = new Headers(response.headers);
  if (response.headers.getSetCookie) {
    const values = response.headers.getSetCookie();
    headers.delete('set-cookie');
    for (const value of values) headers.append('set-cookie', value);
  }
  let body = response.body;
  if (response.ok && body && headers.get('content-type')?.includes('application/json')) {
    const value = await response.json();
    if (value && typeof value === 'object') {
      // Better Auth's API may include a session token in JSON as well as the
      // cookie. This browser surface only relies on HttpOnly cookies.
      for (const key of ['token','accessToken','refreshToken','idToken']) delete value[key];
      if (value.session && typeof value.session === 'object') {
        for (const key of ['token','ipAddress','userAgent']) delete value.session[key];
      }
    }
    headers.delete('content-length');
    body = JSON.stringify(value);
  }
  return new Response(body, { status: response.status, statusText: response.statusText, headers: secureHeaders(headers) });
}
async function sessionFor(auth, request) {
  return auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
}

export async function getIdentity(request, env) {
  const cfg = settings(env);
  if (!cfg || (cfg.pilot && !cfg.password) || new URL(request.url).origin !== cfg.origin) return null;
  const auth = createAuth(env, cfg);
  const session = await sessionFor(auth, request);
  if (!session?.user || (cfg.pilot && !verifiedPilotUser(cfg.owner, session.user))) return null;
  const { id, email, emailVerified, name } = session.user;
  return { id, email, emailVerified: emailVerified === true, membershipEmailVerified: emailVerified === true, name };
}

function allowedRedirect(value, origin) {
  try {
    const url = new URL(value, origin);
    return url.origin === origin && (url.pathname === '/app' || url.pathname === '/app/') &&
      !url.username && !url.password;
  } catch { return false; }
}

export async function handleAuth(request, env, workerContext) {
  const url = new URL(request.url);
  const cfg = settings(env);
  if (request.method === 'GET' && url.pathname === '/api/auth/capabilities') {
    return json(200, { google: Boolean(cfg?.google && url.origin === cfg.origin),
      password: Boolean(cfg?.password && url.origin === cfg.origin) });
  }
  if (!cfg) return json(503, { error: 'Sign-in is not configured or enabled on this environment.' });
  if (url.origin !== cfg.origin) return json(403, { error: 'Invalid request host.' });
  const route = routeFor(url, request.method);
  if (!route) return json(404, { error: 'Not found.' });
  if (route === 'error') return Response.redirect(cfg.origin + '/app/?error=auth', 303);
  if (oauthRoutes.has(route) && !cfg.google) return json(503, { error: 'Google sign-in is not configured.' });
  if (passwordRoutes.has(route) && !cfg.password) return json(503, { error: 'Email and password access is not configured.' });
  if (cfg.pilot && !cfg.password) return json(503, {error:'Owner sign-in is not enabled.'});
  const auth = createAuth(env, cfg, workerContext);
  try {
    let supplied = request;
    let input = {};
    let allowPilotEnrollment = false;
    if (request.method === 'POST') {
      if (request.headers.get('origin') !== cfg.origin || request.headers.get('sec-fetch-site') === 'cross-site')
        return json(403, { error: 'Invalid request origin.' });
      try { input = await readAuthJson(request); }
      catch { return json(400, { error: 'Provide a valid JSON auth request within the size limit.' }); }
      for (const name of sameOriginRedirects) {
        if (name in input && (typeof input[name] !== 'string' || !allowedRedirect(input[name], cfg.origin)))
          return json(400, { error: 'Invalid return route.' });
      }
      if (oauthRoutes.has(route)) {
        if (input.provider !== 'google' || 'idToken' in input || 'scopes' in input ||
            'additionalData' in input) return json(400, { error: 'Use the Google hosted sign-in flow.' });
        input.callbackURL ||= '/app/';
      }
      if (route === 'request-password-reset') input.redirectTo ||= '/app/?mode=reset';
      if (route === 'send-verification-email' || route === 'sign-up/email') input.callbackURL ||= '/app/';
      if (route === 'change-password') input.revokeOtherSessions = true;
    } else if (route === 'verify-email' || route === 'reset-password/token') {
      const callback = url.searchParams.get('callbackURL');
      if (callback && !allowedRedirect(callback, cfg.origin)) return json(400, { error: 'Invalid return route.' });
    }
    if (cfg.pilot && pilotPrivateRoutes.has(route)) {
      const session = await sessionFor(auth, request);
      if (!verifiedPilotUser(cfg.owner, session?.user)) {
        return route === 'get-session' ? json(200, null) : json(401, {error:'Sign in with a verified email first.'});
      }
    }
    const limits = AUTH_LIMITS[route];
    if (limits) {
      const ip = clientIp(request, cfg.local);
      if (!ip) return json(503, { error: 'Request network identity is unavailable.' });
      const remote = await consumeAuthLimit(env.DB, env.BETTER_AUTH_SECRET, route + ':ip', ip, limits[0]);
      if (!remote.allowed) return json(429, { error:'Too many authentication requests.' }, { 'retry-after': String(remote.retryAfter) });
      if (route === 'link-social' || route === 'change-password') {
        const session = await sessionFor(auth, request);
        if (!session?.user?.emailVerified) return json(401, { error:'Sign in with a verified email first.' });
        input.email = session.user.email;
      }
      if (cfg.pilot && pilotAddressRoutes.has(route) && !isPilotOwner(cfg.owner, input.email)) {
        if (route === 'request-password-reset' || route === 'send-verification-email')
          return json(200, {status:true});
        return json(403, {error:'This account is not enabled for the owner test.'});
      }
      if (cfg.pilot && route === 'sign-up/email') {
        if (!cfg.secure || !allowsOwnerBootstrap(env.AUTH_PILOT_BOOTSTRAP_TOKEN, request.headers.get(OWNER_BOOTSTRAP_HEADER))) {
          return json(403, {error:'Owner registration is managed by Shubhavele. Use sign-in or reset your password.'});
        }
        // A fresh pilot starts with an empty auth database. The NOCASE UNIQUE
        // email constraint is authoritative if two enrollments race the read.
        if (await env.DB.prepare('SELECT 1 FROM "user" WHERE email = ?').bind(cfg.owner).first())
          return json(409, {error:'Owner registration is already set up.'});
        input.email = cfg.owner;
        allowPilotEnrollment = true;
      }
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
      if (email && limits[1]) {
        const addr = await consumeAuthLimit(env.DB, env.BETTER_AUTH_SECRET, route + ':email', email, limits[1]);
        if (!addr.allowed) return json(429, { error:'Too many authentication requests.' }, { 'retry-after': String(addr.retryAfter) });
      }
    }
    if (request.method === 'POST') {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      headers.delete(OWNER_BOOTSTRAP_HEADER);
      supplied = new Request(request.url, { method:'POST', headers, body: JSON.stringify(input) });
    }
    return await copyAuthResponse(await (allowPilotEnrollment ? createAuth(env, cfg, workerContext, true) : auth).handler(supplied));
  } catch {
    // Auth exceptions can contain full callback URLs, reset tokens or identifiers.
    return json(503, { error:'Sign-in is temporarily unavailable. Try again later.' });
  }
}

export async function runAuthMaintenance(env) {
  const cfg = settings(env);
  if (!cfg) return;
  await pruneAuthLimits(env.DB);
  if (cfg.password) await drainAuthEmail(env);
}
