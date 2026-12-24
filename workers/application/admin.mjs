// Production-compatible Super Admin module for shubhavele-live-application.
// Completely disabled (returns null / 404) unless SUPER_ADMIN_ENABLED === 'true'
// and OPERATOR_ACCESS service binding is attached. Zero dev bypasses or default passwords.
// Preserves mandatory Cloudflare Access edge identity verification and email matching (70695d8).
import { createRemoteJWKSet, jwtVerify } from 'jose';

const jwksCache = new Map();
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');
const fmtTime = (ms) => {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '—';
  try { return new Date(n).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'; } catch { return '—'; }
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });

const BASE_STYLE = `:root{--bg:#fcf6ec;--card:#fff;--ink:#4c1f2e;--muted:#6e4b56;--line:#ddccbc;--accent:#7a2335}
*{box-sizing:border-box}
body{margin:0;font:16px/1.55 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
a.skip{position:absolute;left:-9999px}
a.skip:focus{position:fixed;top:8px;left:8px;background:var(--accent);color:#fff;padding:8px 12px;border-radius:6px;z-index:99}
main{max-width:56rem;margin:0 auto;padding:1.25rem;overflow-wrap:anywhere}
h1{margin:.2rem 0 .4rem;font-family:Georgia,serif;font-weight:500;font-size:clamp(1.6rem,5vw,2.3rem)}
h2{margin:0 0 .6rem;font-size:1.1rem}
p.meta{margin:0 0 1rem;color:var(--muted);font-size:.92rem;overflow-wrap:anywhere}
section{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1rem;margin-bottom:1rem;min-width:0}
dl{display:grid;grid-template-columns:1fr auto;gap:0 1rem;margin:0}
dt,dd{padding:.55rem 0;border-bottom:1px solid var(--line);margin:0;overflow-wrap:anywhere}
dt:last-of-type,dd:last-of-type{border-bottom:0}
dd{font-variant-numeric:tabular-nums;font-weight:600}
nav{display:flex;flex-wrap:wrap;gap:.35rem 1rem;align-items:center}
nav a{color:var(--ink);display:inline-flex;align-items:center;min-height:44px;text-decoration:underline;text-underline-offset:.2em}
form{display:flex;flex-wrap:wrap;gap:.6rem;align-items:flex-end;max-width:100%}
label{display:grid;gap:.25rem;font-weight:600;font-size:.92rem;flex:1 1 12rem;min-width:0}
input[type=text],input[type=search]{width:100%;max-width:100%;min-height:44px;padding:.5rem .7rem;border:1px solid #9d897c;border-radius:6px;font:inherit;color:var(--ink);background:#fff}
button{min-height:44px;padding:.5rem 1rem;border-radius:6px;border:1px solid var(--accent);background:var(--accent);color:#fff;font:inherit;font-weight:600;cursor:pointer;max-width:100%;overflow-wrap:anywhere}
button.secondary{background:#fff;color:var(--ink);border-color:var(--line)}
.alert{border-left:4px solid var(--accent);background:#fdf0ed;padding:.7rem .9rem;margin:0 0 1rem;border-radius:4px}
.table-wrap{overflow-x:auto;max-width:100%}
table{width:100%;border-collapse:collapse;font-size:.92rem}
th,td{text-align:left;padding:.55rem .6rem;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
th{font-weight:600;color:var(--muted)}
a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:3px}`;

function htmlPage(title, body, status = 200) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>${escapeHtml(title)} · Shubhavele</title>
<style>${BASE_STYLE}</style>
</head>
<body>
<a class="skip" href="#admin-main">Skip to main content</a>
<main id="admin-main">${body}</main>
</body>
</html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      },
    },
  );
}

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
  // Enforce Cloudflare Access RS256 app token strictly (70695d8).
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
    return payload.type === 'app' && typeof payload.email === 'string' && payload.email && typeof payload.sub === 'string' && payload.sub
      ? payload
      : null;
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

async function queryCustomers(db, url) {
  const pageRaw = Number.parseInt(url.searchParams.get('page') ?? '0', 10);
  const page = Number.isSafeInteger(pageRaw) && pageRaw >= 0 && pageRaw <= 1000 ? pageRaw : 0;
  const limit = 25;
  const offset = page * limit;
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  const rows = q
    ? await db
        .prepare(
          `SELECT u.id, u.email, u.emailVerified, u.createdAt,
                  (SELECT COUNT(*) FROM invitations i WHERE i.owner_id = u.id) AS invitations
           FROM user u WHERE u.email LIKE ? ESCAPE '\\' OR u.id = ?
           ORDER BY u.createdAt DESC LIMIT ? OFFSET ?`,
        )
        .bind('%' + escapeLike(q) + '%', q, limit, offset)
        .all()
    : await db
        .prepare(
          `SELECT u.id, u.email, u.emailVerified, u.createdAt,
                  (SELECT COUNT(*) FROM invitations i WHERE i.owner_id = u.id) AS invitations
           FROM user u ORDER BY u.createdAt DESC LIMIT ? OFFSET ?`,
        )
        .bind(limit, offset)
        .all();
  return { page, limit, q, customers: rows.results };
}

function renderMfaPage({ userLabel, errorMessage = '', status = 200 }) {
  return htmlPage(
    'Operator MFA verification',
    `<p class="meta">Shubhavele · Super Admin</p>
<h1>Verify authenticator code</h1>
<p class="meta">Signed in as ${escapeHtml(userLabel)}. Enter the 6-digit code from your enrolled authenticator app to start a 30-minute session-bound operator grant.</p>
${errorMessage ? `<p class="alert" role="alert">${escapeHtml(errorMessage)}</p>` : ''}
<section aria-labelledby="mfa-h">
  <h2 id="mfa-h">Two-step verification</h2>
  <form method="POST" action="/admin/mfa/verify">
    <label>6-digit authenticator code
      <input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
    </label>
    <button type="submit">Verify &amp; open console</button>
  </form>
</section>
<nav><a href="/app/">Return to account</a></nav>`,
    status,
  );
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

  return htmlPage(
    'Super Admin',
    `<p class="meta">Shubhavele · MFA-verified operator console</p>
<h1>Super Admin</h1>
<p class="meta">Signed in as ${escapeHtml(userLabel)}. All reads and actions require active session-bound MFA grants.</p>
<section aria-labelledby="summary-h">
  <h2 id="summary-h">Operational summary</h2>
  <dl>${rows}</dl>
</section>
<section aria-label="Administrative views">
  <nav>
    <a href="/admin/customers/">Customer directory</a>
    <a href="/admin/audit/">Operator audit log</a>
    ${studioLinked ? '<a href="/activate/team/">Studio administration</a>' : ''}
    <a href="/api/super-admin/summary">Summary JSON</a>
    <a href="/app/">Account</a>
  </nav>
</section>
<section aria-label="Session control">
  <form method="POST" action="/admin/mfa/lock">
    <button type="submit" class="secondary">Lock admin session</button>
  </form>
</section>`,
  );
}

function renderCustomersHtml({ page, q, customers }) {
  const tableRows = customers.length
    ? customers
        .map(
          (c) => `<tr>
<td>${escapeHtml(c.email)}</td>
<td>${escapeHtml(c.id)}</td>
<td>${c.emailVerified ? 'Verified' : 'Unverified'}</td>
<td>${escapeHtml(c.invitations)}</td>
<td>${escapeHtml(fmtTime(c.createdAt))}</td>
</tr>`,
        )
        .join('')
    : '<tr><td colspan="5">No matching customers found.</td></tr>';
  const prev = page > 0 ? `<a href="/admin/customers/?page=${page - 1}${q ? '&amp;q=' + encodeURIComponent(q) : ''}">Previous page</a>` : '';
  const next = customers.length === 25 ? `<a href="/admin/customers/?page=${page + 1}${q ? '&amp;q=' + encodeURIComponent(q) : ''}">Next page</a>` : '';
  return htmlPage(
    'Customer directory',
    `<nav><a href="/admin/">← Super Admin</a><a href="/api/super-admin/customers?page=${page}${q ? '&amp;q=' + encodeURIComponent(q) : ''}">JSON</a></nav>
<h1>Customer directory</h1>
<section>
  <form method="GET" action="/admin/customers/">
    <label>Search email or user ID<input type="search" name="q" maxlength="80" value="${escapeHtml(q)}"></label>
    <button type="submit">Search</button>
  </form>
</section>
<section class="table-wrap" aria-label="Customers">
  <table><thead><tr><th>Email</th><th>User ID</th><th>Status</th><th>Invitations</th><th>Created</th></tr></thead><tbody>${tableRows}</tbody></table>
</section>
<nav>${prev}${next}</nav>`,
  );
}

function renderAuditHtml(events) {
  const tableRows = events.length
    ? events
        .map(
          (e) => `<tr>
<td>${escapeHtml(fmtTime(e.recorded_at))}</td>
<td>${escapeHtml(e.event_type)}</td>
<td>${escapeHtml(e.actor_subject || '—')}</td>
<td>${escapeHtml(e.target_subject || '—')}</td>
<td>${escapeHtml(e.action || '—')}</td>
<td>${escapeHtml(e.reason)}</td>
</tr>`,
        )
        .join('')
    : '<tr><td colspan="6">No audit entries recorded.</td></tr>';
  return htmlPage(
    'Operator audit log',
    `<nav><a href="/admin/">← Super Admin</a><a href="/api/super-admin/audit">JSON</a></nav>
<h1>Operator audit log</h1>
<p class="meta">Immutable append-only history (latest 100 entries). Protected against modification and deletion by SQL triggers.</p>
<section class="table-wrap" aria-label="Audit events">
  <table><thead><tr><th>Time</th><th>Event</th><th>Actor</th><th>Target</th><th>Action</th><th>Reason</th></tr></thead><tbody>${tableRows}</tbody></table>
</section>`,
  );
}

function renderDeniedHtml() {
  return htmlPage(
    'Access restricted',
    `<h1>Access restricted</h1>
<p>This console requires an active, MFA-verified operator grant tied to your current session.</p>
<nav><a href="/admin/mfa/">Verify authenticator code</a><a href="/app/">Return to your account</a></nav>`,
    403,
  );
}

async function parseCodeFromRequest(request) {
  const ctype = (request.headers.get('content-type') || '').toLowerCase();
  const raw = await request.text();
  if (raw.length > 1024) return { error: 'request_too_large' };
  if (ctype.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw);
    return { code: (params.get('code') || '').trim() };
  }
  if (ctype.includes('application/json')) {
    try {
      const parsed = JSON.parse(raw);
      return { code: typeof parsed?.code === 'string' ? parsed.code.trim() : '' };
    } catch {
      return { error: 'invalid_json' };
    }
  }
  return { error: 'unsupported_content_type' };
}

/**
 * Handles production Super Admin routes when SUPER_ADMIN_ENABLED === 'true'.
 * Returns null if the path does not belong to Super Admin or if disabled.
 */
export async function handleSuperAdmin(request, env, resolveIdentity) {
  const url = new URL(request.url);
  const path = url.pathname;
  const isAdminPath =
    path === '/admin' ||
    path.startsWith('/admin/') ||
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
  const wantsHtml = (request.headers.get('accept') || '').includes('text/html');

  if (path === '/admin/mfa' || path === '/admin/mfa/') {
    if (!read) return json({ error: 'read_only' }, 405);
    if (!user?.emailVerified) return Response.redirect(env.APP_ORIGIN + '/app/?entry=admin', 303);
    return renderMfaPage({ userLabel: user.email || user.id });
  }

  if (path === '/admin/mfa/verify') {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!user?.emailVerified) return json({ error: 'verified_login_required' }, 401);
    const parsed = await parseCodeFromRequest(request);
    if (parsed.error) return json({ error: parsed.error }, 400);
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/mfa/verify', {
        method: 'POST',
        redirect: 'manual',
        headers: { Cookie: request.headers.get('cookie') || '', 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: user.id, code: parsed.code }),
      }),
    );
    if (resp.status === 200) {
      if (wantsHtml) return Response.redirect(env.APP_ORIGIN + '/admin/', 303);
      return json(await resp.json(), 200);
    }
    const status = resp.status === 429 ? 429 : resp.status === 503 ? 503 : 403;
    const message =
      status === 429
        ? 'Too many failed attempts. Operator MFA verification is temporarily locked.'
        : status === 503
          ? 'Operator MFA service is unavailable.'
          : 'Verification failed. Check that your account is enrolled and the 6-digit code is current.';
    if (wantsHtml) return renderMfaPage({ userLabel: user.email || user.id, errorMessage: message, status });
    return json({ error: status === 429 ? 'mfa_locked_out' : status === 503 ? 'operator_service_unavailable' : 'mfa_verification_failed' }, status);
  }

  if (path === '/admin/mfa/lock') {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (user?.id) {
      const resp = await env.OPERATOR_ACCESS.fetch(
        new Request('https://operator.internal/mfa/lock', {
          method: 'POST',
          redirect: 'manual',
          headers: { Cookie: request.headers.get('cookie') || '', 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: user.id }),
        }),
      );
      if (resp.status === 503) return json({ error: 'operator_service_unavailable' }, 503);
    }
    if (wantsHtml) return Response.redirect(env.APP_ORIGIN + '/app/', 303);
    return json({ locked: true }, 200);
  }

  if (path === '/admin' || path === '/admin/') {
    if (!read) return json({ error: 'read_only' }, 405);
    if (!user?.emailVerified) return Response.redirect(env.APP_ORIGIN + '/app/?entry=admin', 303);
    const denial = await authorizeOperator(request, env, user, 'dashboard.read');
    if (denial) {
      if (wantsHtml && denial.status === 403) return Response.redirect(env.APP_ORIGIN + '/admin/mfa/', 303);
      return denial;
    }
    const summary = await readSummary(env.DB);
    return renderDashboardHtml(summary, { studioLinked: Boolean(env.STUDIO?.fetch), userLabel: user.email || user.id });
  }

  if (path === '/admin/customers' || path === '/admin/customers/') {
    if (!read) return json({ error: 'read_only' }, 405);
    if (!user?.emailVerified) return Response.redirect(env.APP_ORIGIN + '/app/?entry=admin', 303);
    const denial = await authorizeOperator(request, env, user, 'customer.read');
    if (denial) return wantsHtml && denial.status === 403 ? renderDeniedHtml() : denial;
    return renderCustomersHtml(await queryCustomers(env.DB, url));
  }

  if (path === '/admin/audit' || path === '/admin/audit/') {
    if (!read) return json({ error: 'read_only' }, 405);
    if (!user?.emailVerified) return Response.redirect(env.APP_ORIGIN + '/app/?entry=admin', 303);
    const denial = await authorizeOperator(request, env, user, 'audit.read');
    if (denial) return wantsHtml && denial.status === 403 ? renderDeniedHtml() : denial;
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/audit?subject=' + encodeURIComponent(user.id), {
        method: 'GET',
        redirect: 'manual',
        headers: { Cookie: request.headers.get('cookie') || '' },
      }),
    );
    if (resp.status === 503) return json({ error: 'operator_service_unavailable' }, 503);
    if (resp.status !== 200) return wantsHtml ? renderDeniedHtml() : json({ error: 'operator_access_required' }, 403);
    const { events } = await resp.json();
    return renderAuditHtml(events || []);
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
    const { page, limit, customers } = await queryCustomers(env.DB, url);
    return json({ page, limit, customers });
  }

  if (path === '/api/super-admin/audit') {
    if (!read) return json({ error: 'read_only' }, 405);
    const denial = await authorizeOperator(request, env, user, 'audit.read');
    if (denial) return denial;
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/audit?subject=' + encodeURIComponent(user.id), {
        method: 'GET',
        redirect: 'manual',
        headers: { Cookie: request.headers.get('cookie') || '' },
      }),
    );
    if (resp.status === 503) return json({ error: 'operator_service_unavailable' }, 503);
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
    const resp = await env.OPERATOR_ACCESS.fetch(
      new Request('https://operator.internal/revoke', {
        method: 'POST',
        redirect: 'manual',
        headers: { Cookie: request.headers.get('cookie') || '', 'Content-Type': 'application/json' },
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
