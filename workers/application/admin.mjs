// Production-compatible Super Admin module for shubhavele-live-application.
// Completely disabled (returns null / 404) unless SUPER_ADMIN_ENABLED === 'true'
// and OPERATOR_ACCESS service binding is attached. Zero dev bypasses or default passwords.
import { createRemoteJWKSet, jwtVerify } from 'jose';

const jwksCache = new Map();
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });

export function superAdminEnabled(env) {
  return (
    env?.SUPER_ADMIN_ENABLED === 'true' &&
    typeof env?.OPERATOR_ACCESS?.fetch === 'function' &&
    !env.AUTH_LOCAL_DEV &&
    !env.TEST_COMMERCE &&
    !env.AUTH_EMAIL_MODE &&
    typeof env.APP_ORIGIN === 'string' &&
    env.APP_ORIGIN.startsWith('https://')
  );
}

async function verifyAccessJwt(request, env) {
  // If Cloudflare Access issuer/audience are configured, enforce RS256 app token strictly.
  if (!env.ACCESS_ISSUER || !env.ACCESS_AUD) return null;
  const issuer = env.ACCESS_ISSUER;
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_AUD || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return false;
  if (!jwksCache.has(issuer)) jwksCache.set(issuer, createRemoteJWKSet(new URL(issuer + '/cdn-cgi/access/certs')));
  try {
    const { payload } = await jwtVerify(token, jwksCache.get(issuer), {
      issuer,
      audience: env.ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub', 'email'],
    });
    return payload.type === 'app' && typeof payload.email === 'string' && payload.email && typeof payload.sub === 'string' && payload.sub ? payload : null;
  } catch {
    return false;
  }
}

export async function authorizeOperator(request, env, user, action) {
  if (!user?.emailVerified) return json({ error: 'verified_login_required' }, 401);
  if (!env?.OPERATOR_ACCESS?.fetch) return json({ error: 'operator_service_unavailable' }, 503);
  const cookie = request.headers.get('cookie');
  if (!cookie) return json({ error: 'operator_access_required' }, 403);
  try {
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/authorize', {
        method: 'POST',
        redirect: 'manual',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: user.id, action }),
      }),
    );
    if (resp.status === 503) return json({ error: 'operator_service_unavailable' }, 503);
    if (resp.status !== 200) return json({ error: 'operator_access_required' }, 403);
    const grant = await resp.json();
    if (
      grant?.subject !== user.id ||
      grant?.action !== action ||
      grant?.mfaVerified !== true ||
      !Number.isSafeInteger(grant?.expiresAt) ||
      grant.expiresAt <= Date.now()
    ) {
      return json({ error: 'operator_access_required' }, 403);
    }
    return null;
  } catch {
    return json({ error: 'operator_service_unavailable' }, 503);
  }
}

async function readSummary(db, now = Date.now()) {
  const row = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM user) AS customers,
        (SELECT COUNT(*) FROM user WHERE emailVerified = 1) AS verifiedCustomers,
        (SELECT COUNT(*) FROM invitations) AS invitations,
        (SELECT COALESCE(SUM(bytes), 0) FROM media) AS privateMediaBytes,
        (SELECT COUNT(*) FROM publication_live WHERE kind = 'live' AND (expires_at IS NULL OR expires_at > ?)) AS liveHostedSites,
        (SELECT COUNT(*) FROM publication_jobs WHERE work_state = 'retry') AS publicationRetries,
        (SELECT COUNT(*) FROM payment_orders WHERE state = 'paid') AS paidOrders,
        (SELECT COUNT(*) FROM commerce_events) AS commerceEvents`,
    )
    .bind(now)
    .first();
  return Object.fromEntries(Object.entries(row || {}).map(([k, v]) => [k, Number(v ?? 0)]));
}

function renderDashboardHtml(summary, { studioLinked, userLabel }) {
  const rows = [
    ['Total customers', summary.customers],
    ['Verified customers', summary.verifiedCustomers],
    ['Invitations created', summary.invitations],
    ['Live hosted invitations', summary.liveHostedSites],
    ['Private media (bytes)', summary.privateMediaBytes],
    ['Publication retries queued', summary.publicationRetries],
    ['Paid orders recorded', summary.paidOrders],
    ['Commerce audit events', summary.commerceEvents],
  ]
    .map(([label, val]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(val)}</dd>`)
    .join('');

  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Super Admin · Shubhavele</title>
<style>
  :root{--bg:#fcf6ec;--card:#fff;--ink:#4c1f2e;--muted:#6e4b56;--line:#ddccbc;--accent:#7a2335}
  *{box-sizing:border-box}
  body{margin:0;font:16px/1.55 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
  a.skip{position:absolute;left:-9999px}
  a.skip:focus{position:fixed;top:8px;left:8px;background:var(--accent);color:#fff;padding:8px 12px;border-radius:6px;z-index:99}
  main{max-width:48rem;margin:0 auto;padding:1.25rem}
  h1{margin:.2rem 0 .4rem;font-family:Georgia,serif;font-weight:500;font-size:clamp(1.7rem,5vw,2.3rem)}
  p.meta{margin:0 0 1.2rem;color:var(--muted);font-size:.92rem;overflow-wrap:anywhere}
  section{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1rem;margin-bottom:1rem}
  dl{display:grid;grid-template-columns:1fr auto;gap:0 1rem;margin:0}
  dt,dd{padding:.6rem 0;border-bottom:1px solid var(--line);margin:0;overflow-wrap:anywhere}
  dt:last-of-type,dd:last-of-type{border-bottom:0}
  dd{font-variant-numeric:tabular-nums;font-weight:600}
  nav{display:flex;flex-wrap:wrap;gap:.5rem 1rem}
  nav a{color:var(--ink);display:inline-flex;align-items:center;min-height:44px;text-decoration:underline;text-underline-offset:.2em}
  a:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
</style>
</head>
<body>
<a class="skip" href="#admin-main">Skip to admin dashboard</a>
<main id="admin-main">
  <p class="meta">Shubhavele · MFA-verified operator console</p>
  <h1>Super Admin</h1>
  <p class="meta">Signed in as ${escapeHtml(userLabel)}. All reads and actions require active session-bound MFA grants.</p>
  <section aria-labelledby="summary-h">
    <h2 id="summary-h" style="margin:0 0 .5rem;font-size:1.1rem">Operational summary</h2>
    <dl>${rows}</dl>
  </section>
  <section aria-label="Administrative actions">
    <nav>
      <a href="/api/super-admin/summary">Summary JSON</a>
      <a href="/api/super-admin/customers?page=0">Customer directory JSON</a>
      <a href="/api/super-admin/audit">Operator audit log JSON</a>
      ${studioLinked ? '<a href="/activate/team/">Studio administration</a>' : ''}
      <a href="/app/">Account and sign out</a>
    </nav>
  </section>
</main>
</body>
</html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      },
    },
  );
}

function renderDeniedHtml() {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Access restricted · Shubhavele</title>
<style>
  body{margin:0;padding:2rem 1.25rem;font:16px/1.55 system-ui,-apple-system,sans-serif;background:#fcf6ec;color:#4c1f2e}
  main{max-width:34rem;margin:0 auto;background:#fff;border:1px solid #ddccbc;border-radius:10px;padding:1.5rem}
  h1{margin:0 0 .5rem;font-family:Georgia,serif;font-weight:500}
  a{color:#4c1f2e;display:inline-flex;align-items:center;min-height:44px;text-underline-offset:.2em}
  a:focus-visible{outline:3px solid #7a2335;outline-offset:3px}
</style>
</head>
<body>
<main>
  <h1>Access restricted</h1>
  <p>This console requires an active, MFA-verified operator grant tied to your current session.</p>
  <a href="/app/">Return to your account</a>
</main>
</body>
</html>`,
    {
      status: 403,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      },
    },
  );
}

const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');

/**
 * Handles production Super Admin routes when SUPER_ADMIN_ENABLED === 'true'.
 * Returns null if the path does not belong to Super Admin or if disabled.
 */
export async function handleSuperAdmin(request, env, resolveIdentity) {
  const url = new URL(request.url);
  const path = url.pathname;
  const isAdminPath =
    path === '/admin' ||
    path === '/admin/' ||
    path.startsWith('/api/super-admin/') ||
    /^\/(api|activate)\/team(\/|$)/.test(path);
  if (!isAdminPath) return null;
  if (!superAdminEnabled(env)) return null;
  if (url.origin !== env.APP_ORIGIN) return json({ error: 'not_found' }, 404);
  const edgeIdentity = await verifyAccessJwt(request, env);
  if (!edgeIdentity) return json({ error: 'access_required' }, 403);

  const read = request.method === 'GET' || request.method === 'HEAD';
  if (!read && request.headers.get('origin') !== env.APP_ORIGIN) {
    return json({ error: 'origin_required' }, 403);
  }

  const user = await resolveIdentity(request, env);
  if (user?.emailVerified && (typeof user.email !== 'string' || user.email.trim().toLowerCase() !== edgeIdentity.email.trim().toLowerCase())) {
    return json({ error: 'operator_identity_mismatch' }, 403);
  }

  if (path === '/admin' || path === '/admin/') {
    if (!read) return json({ error: 'read_only' }, 405);
    if (!user?.emailVerified) return Response.redirect(env.APP_ORIGIN + '/app/?entry=admin', 303);
    const denial = await authorizeOperator(request, env, user, 'dashboard.read');
    if (denial) {
      return (request.headers.get('accept') || '').includes('text/html') && denial.status === 403
        ? renderDeniedHtml()
        : denial;
    }
    const summary = await readSummary(env.DB);
    return renderDashboardHtml(summary, { studioLinked: Boolean(env.STUDIO?.fetch), userLabel: user.email || user.id });
  }

  if (path === '/api/super-admin/summary') {
    if (!read) return json({ error: 'read_only' }, 405);
    const denial = await authorizeOperator(request, env, user, 'dashboard.read');
    if (denial) return denial;
    return json(await readSummary(env.DB));
  }

  if (path === '/api/super-admin/customers') {
    if (!read) return json({ error: 'read_only' }, 405);
    const denial = await authorizeOperator(request, env, user, 'customer.read');
    if (denial) return denial;
    const pageRaw = Number.parseInt(url.searchParams.get('page') ?? '0', 10);
    const page = Number.isSafeInteger(pageRaw) && pageRaw >= 0 && pageRaw <= 1000 ? pageRaw : 0;
    const limit = 25;
    const offset = page * limit;
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
    const rows = q
      ? await env.DB.prepare(
          `SELECT u.id, u.email, u.emailVerified, u.createdAt,
                  (SELECT COUNT(*) FROM invitations i WHERE i.owner_id = u.id) AS invitations
           FROM user u WHERE u.email LIKE ? ESCAPE '\\' OR u.id = ?
           ORDER BY u.createdAt DESC LIMIT ? OFFSET ?`,
        ).bind('%' + escapeLike(q) + '%', q, limit, offset).all()
      : await env.DB.prepare(
          `SELECT u.id, u.email, u.emailVerified, u.createdAt,
                  (SELECT COUNT(*) FROM invitations i WHERE i.owner_id = u.id) AS invitations
           FROM user u ORDER BY u.createdAt DESC LIMIT ? OFFSET ?`,
        ).bind(limit, offset).all();
    return json({ page, limit, customers: rows.results });
  }

  if (path === '/api/super-admin/audit') {
    if (!read) return json({ error: 'read_only' }, 405);
    const denial = await authorizeOperator(request, env, user, 'audit.read');
    if (denial) return denial;
    const cookie = request.headers.get('cookie') || '';
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/audit?subject=' + encodeURIComponent(user.id), {
        method: 'GET',
        redirect: 'manual',
        headers: { Cookie: cookie },
      }),
    );
    if (resp.status !== 200) return json({ error: 'operator_access_required' }, 403);
    return json(await resp.json());
  }

  if (path === '/api/super-admin/operators/revoke') {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const denial = await authorizeOperator(request, env, user, 'operator.revoke');
    if (denial) return denial;
    let body;
    try {
      const raw = await request.text();
      if (raw.length > 2048) return json({ error: 'request_too_large' }, 413);
      body = JSON.parse(raw);
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    const target = typeof body?.target === 'string' && body.target.length > 0 && body.target.length <= 128 ? body.target : null;
    if (!target) return json({ error: 'target_required' }, 400);
    const cookie = request.headers.get('cookie') || '';
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/revoke', {
        method: 'POST',
        redirect: 'manual',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor: user.id,
          target,
          revokeSubject: body?.revokeSubject === true,
          reason: typeof body?.reason === 'string' ? body.reason.slice(0, 120) : 'operator_revocation',
        }),
      }),
    );
    if (resp.status === 503) return json({ error: 'operator_service_unavailable' }, 503);
    if (resp.status !== 200) return json({ error: 'operator_access_required' }, 403);
    return json(await resp.json());
  }

  // Delegate Studio team operations only after session-bound studio.manage MFA check.
  if (/^\/(api|activate)\/team(\/|$)/.test(path)) {
    const denial = await authorizeOperator(request, env, user, 'studio.manage');
    if (denial) return denial;
    if (!env.STUDIO?.fetch) return json({ error: 'studio_unavailable' }, 503);
    const headers = new Headers(request.headers);
    headers.delete('cf-access-jwt-assertion');
    return env.STUDIO.fetch(new Request(request, { headers, redirect: 'manual' }));
  }

  return json({ error: 'not_found' }, 404);
}
