import { googlePolicy, googleOwnerValidator, isOwnerSession, googleOwnerAccountId } from './google-owner.mjs';
import { betterAuth } from 'better-auth';
import { nativeEnabled, nativePlugin, nativeBefore, nativeAfter, hasNativeOperatorProof, readNativeOperatorProof } from './operator-native-assurance.mjs';
import { AUTH_LIMITS, clientIp, consumeAuthLimit, pruneAuthLimits, readAuthJson, routeFor } from './auth-security.mjs';
import { AUTH_MAIL_TTL, drainAuthEmail, enqueueAuthEmail, processAuthEmail } from './auth-email.mjs';

const sameOriginRedirects = ['callbackURL','errorCallbackURL','newUserCallbackURL','redirectTo'];
const oauthRoutes = new Set(['sign-in/social','link-social','callback/google']);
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
  const capture = origin.local && env.APP_ENV === 'development' && env.AUTH_EMAIL_MODE === 'capture';
  const google=googlePolicy(env,origin.origin);
  return {
    ...origin,
    password: (capture || (Boolean(env.RESEND_API_KEY) && Boolean(env.AUTH_FROM))) &&
      typeof env.AUTH_EMAIL_OUTBOX_KEY === 'string' && env.AUTH_EMAIL_OUTBOX_KEY.length >= 32,
    google: google.enabled, googleOwnerPilot: google.pilot,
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

function createAuth(env, cfg, workerContext) {
  const queue = purpose => async data => {
    // A durable queued row exists before the request succeeds. Prompt retries don't
    // reveal whether a known mailbox is registered. At most one provider send
    // per idempotency key, even after a lost provider response.
    const id = await enqueueAuthEmail(env, purpose, data);
    if (workerContext?.waitUntil) workerContext.waitUntil(processAuthEmail(env, id).catch(() => {}));
  };
  return betterAuth({
    appName: 'Shubhavele',
    secret: env.BETTER_AUTH_SECRET,
    baseURL: cfg.origin,
    basePath: '/api/auth',
    trustedOrigins: [cfg.origin],
    plugins: nativeEnabled(env,cfg)?[nativePlugin()]:[],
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
    user: cfg.googleOwnerPilot ? {validateUserInfo:googleOwnerValidator(env)} : undefined,
    socialProviders: cfg.google ? {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        // Authentication needs identity only, not incremental access to Google APIs.
        disableDefaultScope: true,
        scope: ['openid', 'email', 'profile'],
        includeGrantedScopes: false,
        disableImplicitSignUp: cfg.googleOwnerPilot,
        disableSignUp: cfg.googleOwnerPilot,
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
    databaseHooks: { account: { create: { before: async data => {
      const account=cfg.googleOwnerPilot ? await googleOwnerAccountId(data,env) : data;
      return account ? noProviderTokens(account) : false;
    } }, update: { before: noProviderTokens } } },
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
// Keep email-link failures out of the existing Google error flow, and leave
// the credential-bearing request URL before rendering any recovery content.
const VERIFICATION_HELP = '/api/auth/verification-help';
const emailHelpPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Email verification link unavailable | Shubhavele</title>
<style>html{color-scheme:light;background:#f6f1e7;color:#251d18;font:1rem/1.6 system-ui}body{margin:0}
main{box-sizing:border-box;max-width:38rem;margin:clamp(1rem,10vh,6rem) auto;padding:1.5rem}
h1{font:normal 2rem/1.18 Georgia,serif}a{color:#54283b;font-weight:650}
a:focus-visible{outline:3px solid currentColor;outline-offset:4px}</style></head>
<body><main><p>Shubhavele account</p><h1>Email verification link unavailable</h1>
<p>This link may have expired or been copied incorrectly.</p>
<p>Open sign-in and choose <strong>Resend verification email</strong> to get a fresh link.</p>
<p><a href="/app/">Open sign-in</a></p></main></body></html>`;
function verificationHelp() {
  return new Response(emailHelpPage, { headers: secureHeaders(new Headers({
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    'x-robots-tag': 'noindex, nofollow',
  })) });
}
function changedVerificationError(response, requestUrl, origin) {
  if (![302,303,307,308].includes(response.status)) return false;
  const location=response.headers.get('location');
  if (!location || !allowedRedirect(location,origin)) return false;
  const current=new URL(location,origin).searchParams.getAll('error');
  const original=new URL(requestUrl.searchParams.get('callbackURL')||'/app/',origin).searchParams.getAll('error');
  return current.length>0 && JSON.stringify(current)!==JSON.stringify(original);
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
      for (const key of ['token','accessToken','refreshToken','idToken','backupCodes']) delete value[key];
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
  if (!cfg || new URL(request.url).origin !== cfg.origin) return null;
  const auth = createAuth(env, cfg);
  const session = await sessionFor(auth, request);
  if (!session?.user) return null;
  const { id, email, emailVerified, name } = session.user;
  return { id, email, emailVerified: emailVerified === true, membershipEmailVerified: emailVerified === true, name };
}

// Server-only lookup for the future private operator authorization adapter. No HTTP route, role or grant.
export async function resolveNativeOperatorAssurance(request, env) {
  const cfg=settings(env);
  if(!nativeEnabled(env,cfg)||new URL(request.url).origin!==cfg.origin)return null;
  const session=await sessionFor(createAuth(env,cfg),request);
  const proof=await readNativeOperatorProof(env,cfg,session);
  if(!proof)return null;
  return {subject:session.user.id,sessionId:session.session.id,issuedAt:proof.issued_ms,expiresAt:proof.expires_ms};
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
  if(request.method==='GET'&&url.pathname==='/api/auth/operator-capabilities'){
    // Hide this owner-only surface uniformly whenever unavailable, unauthenticated or unprovisioned.
    if(!nativeEnabled(env,cfg)||url.origin!==cfg.origin)return json(404,{error:'Not found.'});
    try{
      const session=await sessionFor(createAuth(env,cfg),request);
      if(session?.user?.emailVerified!==true||session.user.id!==env.OPERATOR_TOTP_OWNER_ID)return json(404,{error:'Not found.'});
      const row=await env.DB.prepare(`SELECT o.enrollment_digest IS NOT NULL AND o.enrollment_expires_ms>? AS key_live,
        t.id IS NOT NULL AND t.verified=0 AS pending, COALESCE(t.verified=1,0) AS factor_verified,
        COALESCE(t.verified=1 AND u.twoFactorEnabled=1,0) AS enrolled
        FROM operator_native_subject o JOIN user u ON u.id=o.user_id LEFT JOIN twoFactor t ON t.userId=u.id
        WHERE o.user_id=? AND o.active=1 AND u.emailVerified=1`).bind(Date.now(),session.user.id).first();
      if(!row)return json(404,{error:'Not found.'});
      return json(200,{canEnroll:row.key_live===1&&row.factor_verified!==1,enrollmentPending:row.pending===1,
        enrolled:row.enrolled===1,hasFreshAssurance:await hasNativeOperatorProof(env,cfg,session)});
    }catch{return json(503,{error:'Operator verification is temporarily unavailable.'});}
  }
  if (!cfg) return json(503, { error: 'Sign-in is not configured or enabled on this environment.' });
  if (url.origin !== cfg.origin) return json(403, { error: 'Invalid request host.' });
  const route = routeFor(url, request.method);
  if (!route || (route.startsWith('two-factor/') && !nativeEnabled(env,cfg))) return json(404, { error: 'Not found.' });
  if (route === 'error') return Response.redirect(cfg.origin + '/app/?error=auth', 303);
  if (route === 'verification-help') return verificationHelp();
  if (oauthRoutes.has(route) && !cfg.google) return json(503, { error: 'Google sign-in is not configured.' });
  if (passwordRoutes.has(route) && !cfg.password) return json(503, { error: 'Email and password access is not configured.' });
  const auth = createAuth(env, cfg, workerContext);
  try {
    let supplied = request;
    let input = {};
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
    const limits = AUTH_LIMITS[route];
    if (limits) {
      const ip = clientIp(request, cfg.local);
      if (!ip) return json(503, { error: 'Request network identity is unavailable.' });
      const remote = await consumeAuthLimit(env.DB, env.BETTER_AUTH_SECRET, route + ':ip', ip, limits[0]);
      if (!remote.allowed) return json(429, { error:'Too many authentication requests.' }, { 'retry-after': String(remote.retryAfter) });
      if (route === 'link-social' || route === 'change-password') {
        const session = await sessionFor(auth, request);
        if (!session?.user?.emailVerified) return json(401, { error:'Sign in with a verified email first.' });
        if(route==='link-social' && cfg.googleOwnerPilot && !isOwnerSession(session,env))return json(403,{error:'Google connection unavailable.'});
        input.email = session.user.email;
      }
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
      if (email && limits[1]) {
        const addr = await consumeAuthLimit(env.DB, env.BETTER_AUTH_SECRET, route + ':email', email, limits[1]);
        if (!addr.allowed) return json(429, { error:'Too many authentication requests.' }, { 'retry-after': String(addr.retryAfter) });
      }
    }
    const proofContext=await nativeBefore({route,input,request,auth,env,cfg});
    if(proofContext.response)return proofContext.response;
    input=proofContext.input??input;
    if (request.method === 'POST') {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      supplied = new Request(request.url, { method:'POST', headers, body: JSON.stringify(input) });
    }
    const upstream=await auth.handler(supplied);
    const response=await nativeAfter({route,response:upstream,auth,env,input,ctx:proofContext});
    if(route==='verify-email' && changedVerificationError(response,url,cfg.origin)){
      return new Response(null,{status:303,headers:secureHeaders(new Headers({location:cfg.origin+VERIFICATION_HELP}))});
    }
    return await copyAuthResponse(response);
  } catch {
    // Auth exceptions can contain full callback URLs, reset tokens or identifiers.
    return json(503, { error:'Sign-in is temporarily unavailable. Try again later.' });
  }
}

export async function runAuthMaintenance(env) {
  const cfg = settings(env);
  if (!cfg) return;
  await pruneAuthLimits(env.DB);
  if(nativeEnabled(env,cfg)) {
    for(const table of ['operator_native_proof','operator_native_challenge','operator_native_code_use'])await env.DB.prepare('DELETE FROM '+table+' WHERE rowid IN (SELECT rowid FROM '+table+' WHERE expires_ms<=? LIMIT 100)').bind(Date.now()).run();
  }
  if (cfg.password) await drainAuthEmail(env);
}
