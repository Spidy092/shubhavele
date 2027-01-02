import {customerSettingsPage} from './admin-customer-settings.mjs';
// Production-compatible Super Admin module for shubhavele-live-application.
// Completely disabled (returns null / 404) unless SUPER_ADMIN_ENABLED === 'true'
// and OPERATOR_ACCESS service binding is attached. Zero dev bypasses or default passwords.
// Preserves mandatory Cloudflare Access edge identity verification and email matching (70695d8).
import { createRemoteJWKSet, jwtVerify } from 'jose';
import {handlePolicySave} from './admin-policy-save.mjs';
import { handleAuth, resolveNativeOperatorAssurance } from './auth.mjs';
import { renderAdminEntry } from './admin-entry.mjs';
import { renderNativeAdminDashboard } from './admin-dashboard.mjs';
import {handleNativeWorkbench,nativeWorkbenchLinks} from './native-workbench.mjs';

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
.table-hint{display:none;font-size:.9rem;color:var(--muted);margin:.2rem 0 .6rem}
@media(max-width:730px){.table-hint{display:block}}
table{width:100%;min-width:42rem;border-collapse:collapse;font-size:.92rem}
th,td{text-align:left;padding:.55rem .6rem;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
th{font-weight:600;color:var(--muted)}
a:focus-visible,button:focus-visible,input:focus-visible,.table-wrap:focus-visible{outline:3px solid var(--accent);outline-offset:3px}`;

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
  // Preserve the existing authorized aggregate field set. An unavailable
  // or malformed driver value is not an observed zero and must not be
  // coerced before the JSON summary and dashboard render it.
  const fields = ['customers','verifiedCustomers','invitations','privateMediaBytes',
    'liveHostedSites','publicationRetries','paidOrders','commerceEvents'];
  return Object.fromEntries(fields.map(key => {
    const field = Object.getOwnPropertyDescriptor(row ?? {}, key);
    const value = field && Object.hasOwn(field, 'value') ? field.value : null;
    return [key, Number.isSafeInteger(value) && value >= 0 ? value : null];
  }));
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
           ORDER BY u.createdAt DESC,u.id LIMIT ? OFFSET ?`,
        )
        .bind('%' + escapeLike(q) + '%', q, limit + 1, offset)
        .all()
    : await db
        .prepare(
          `SELECT u.id, u.email, u.emailVerified, u.createdAt,
                  (SELECT COUNT(*) FROM invitations i WHERE i.owner_id = u.id) AS invitations
           FROM user u ORDER BY u.createdAt DESC,u.id LIMIT ? OFFSET ?`,
        )
        .bind(limit + 1, offset)
        .all();
  if (rows?.success !== true || !Array.isArray(rows.results) || rows.results.length > limit + 1 ||
      // D1 returns SQLite INTEGER booleans as numeric 0/1 and COUNT as a number.
      // A malformed successful row cannot confirm verification or invitation counts.
      rows.results.some(row => !row || typeof row !== 'object' || Array.isArray(row) ||
        (row.emailVerified !== 0 && row.emailVerified !== 1) ||
        !Number.isSafeInteger(row.invitations) || row.invitations < 0)) {
    throw Error('Customer directory read unavailable');
  }
  // One scoped lookahead confirms that the next page actually exists;
  // it never enters the returned customer records or changes the API shape.
  return { page, limit, q, customers: rows.results.slice(0, limit), hasMore: page < 1000 && rows.results.length > limit };
}

function renderDashboardHtml(summary, { studioLinked, userLabel, native = false, scopedTools = [] }) {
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
<p class="meta">Signed in as ${escapeHtml(userLabel)}. ${native ? 'Read-only owner summary. Fresh verification expires after five minutes; other tools require separate, exact permissions.' : 'All reads and actions require active session-bound MFA grants.'}</p>
<section aria-labelledby="summary-h">
  <h2 id="summary-h">Operational summary</h2>
  <dl>${rows}</dl>
</section>
<section aria-label="Administrative views">
  <nav>
    ${native ? "" : '<a href="/admin/customers/">Customer directory</a><a href="/admin/audit/">Operator audit log</a>'}
    ${native && scopedTools.length ? '<a href="/admin/tools/">Scoped operator tools</a>'+scopedTools.map(x=>'<a href="'+escapeHtml(x.href)+'">'+escapeHtml(x.title)+'</a>').join('') : ''}
    ${!native && studioLinked ? '<a href="/activate/team/">Studio administration</a>' : ''}
    <a href="/api/super-admin/summary">Summary JSON</a>
    <a href="/app/">Account and sign out</a>
    ${native ? '<a href="/app/operator-mfa/">Owner verification</a>' : ''}
  </nav>
</section>`,
  );
}

function renderCustomersHtml({ page, q, customers, hasMore }) {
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
    : page > 0
      ? '<tr><td colspan="5">No customers on this page. Return to the first page to check current results.</td></tr>'
      : '<tr><td colspan="5">No matching customers found.</td></tr>';
  const first = page > 0 && customers.length === 0 ? `<a href="/admin/customers/?page=0${q ? '&amp;q=' + encodeURIComponent(q) : ''}">First page</a>` : '';
  const prev = page > 0 ? `<a href="/admin/customers/?page=${page - 1}${q ? '&amp;q=' + encodeURIComponent(q) : ''}">Previous page</a>` : '';
  const next = hasMore ? `<a href="/admin/customers/?page=${page + 1}${q ? '&amp;q=' + encodeURIComponent(q) : ''}">Next page</a>` : '';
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
<p class="table-hint" id="customers-scroll">Scroll the table to see all columns.</p>
<section class="table-wrap" aria-label="Customers" aria-describedby="customers-scroll" tabindex="0">
  <table><thead><tr><th scope="col">Email</th><th scope="col">User ID</th><th scope="col">Status</th><th scope="col">Invitations</th><th scope="col">Created</th></tr></thead><tbody>${tableRows}</tbody></table>
</section>
<nav aria-label="Customer directory pages">${first}${prev}${next}</nav>`,
  );
}

function renderCustomerDirectoryUnavailable(url) {
  const pageRaw = Number.parseInt(url.searchParams.get('page') ?? '0', 10);
  const page = Number.isSafeInteger(pageRaw) && pageRaw >= 0 && pageRaw <= 1000 ? pageRaw : 0;
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  const params = new URLSearchParams();
  if (page) params.set('page', String(page));
  if (q) params.set('q', q);
  const search = params.toString();
  const retryHref = '/admin/customers/' + (search ? '?' + search : '');
  return htmlPage('Customer directory unavailable', `<h1>Customer directory unavailable</h1><p>The service could not confirm matching customers. This does not mean no customers exist.</p><nav aria-label="Customer directory recovery"><a href="${escapeHtml(retryHref)}">Reload customer directory</a><a href="/admin/">Back to Super Admin</a></nav>`, 503);
}

// Preserve a genuine empty result, never present an unconfirmed read as empty.
async function renderCustomerDirectoryRead(db, url, asHtml) {
  try {
    const data = await queryCustomers(db, url);
    if (asHtml) return renderCustomersHtml(data);
    const { page, limit, customers } = data;
    return json({ page, limit, customers });
  } catch {
    return asHtml
      ? renderCustomerDirectoryUnavailable(url)
      : json({ error: 'operator_service_unavailable' }, 503);
  }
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
<p class="table-hint" id="audit-scroll">Scroll the table to see all columns.</p>
<section class="table-wrap" aria-label="Audit events" aria-describedby="audit-scroll" tabindex="0">
  <table><thead><tr><th scope="col">Time</th><th scope="col">Event</th><th scope="col">Actor</th><th scope="col">Target</th><th scope="col">Action</th><th scope="col">Reason</th></tr></thead><tbody>${tableRows}</tbody></table>
</section>`,
  );
}

// Both existing audit surfaces consume only the exact bounded producer shape.
const auditUnavailable = (asHtml) => asHtml
  ? htmlPage('Audit history unavailable', '<h1>Audit history unavailable</h1><p>The service could not confirm the recorded history. This does not mean no entries exist.</p><nav aria-label="Audit history recovery"><a href="/admin/audit/">Reload audit history</a><a href="/admin/">Back to Super Admin</a></nav>', 503)
  : json({ error: 'operator_service_unavailable' }, 503);
function validAuditEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event) ||
      Object.keys(event).sort().join(',') !== 'action,actor_subject,event_type,id,reason,recorded_at,target_subject') return false;
  const textOrNull = value => value === null || typeof value === 'string';
  return Number.isSafeInteger(event.id) && event.id > 0 && Number.isSafeInteger(event.recorded_at) &&
    ['authorize_allow', 'authorize_deny', 'grant_revoked', 'subject_revoked'].includes(event.event_type) &&
    [event.actor_subject, event.target_subject, event.action].every(textOrNull) && typeof event.reason === 'string';
}
async function renderAuditReadResult(response, asHtml) {
  try {
    const payload = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).join(',') !== 'events' ||
        !Array.isArray(payload.events) || payload.events.length > 100 || !payload.events.every(validAuditEvent))
      return auditUnavailable(asHtml);
    return asHtml ? renderAuditHtml(payload.events) : json(payload);
  } catch {
    return auditUnavailable(asHtml);
  }
}

function renderDeniedHtml({ native = false, owner = false } = {}) {
  return htmlPage(
    'Access restricted',
    `<h1>Access restricted</h1>
<p>${native ? 'This console needs a freshly verified, explicitly authorized owner session.' : 'This console requires an active, MFA-verified operator grant tied to your current session.'}</p>
<nav>${native && owner ? '<a href="/app/operator-mfa/">Owner verification</a>' : ''}<a href="/app/">Return to your account</a></nav>`,
    403,
  );
}

// Native Better Auth session assurance can authorize ONLY an explicitly scoped, read-only summary.
async function handleNativeAdmin(request, env, resolveIdentity) {
  const url = new URL(request.url);
  const page = url.pathname === '/admin' || url.pathname === '/admin/';
  const summary = url.pathname === '/api/super-admin/summary';
  const accept = request.headers.get('accept') || '';
  // The actual document is HTML by default; the API and explicit JSON callers keep their contract.
  const wantsHtml = page && ['GET','HEAD'].includes(request.method) &&
    (!accept.includes('application/json') || accept.includes('text/html'));
  const entry = state => renderAdminEntry(state,{head:request.method==='HEAD'});
  const unavailable = (error='operator_service_unavailable') =>
    wantsHtml ? entry('temporary-unavailable') : json({error},503);
  if (env.OPERATOR_TOTP_ENABLED !== 'true' || env.REQUIRE_CLOUDFLARE_ACCESS === 'true' ||
      env.APP_ORIGIN !== 'https://shubhavele.life' || env.APP_ENV !== 'production') {
    return unavailable('operator_mode_unavailable');
  }
  if (url.pathname === '/api/super-admin/customer-policy' && env.NATIVE_POLICY_SAVE === 'enabled') {
    return handlePolicySave(request,env,resolveIdentity,resolveNativeOperatorAssurance);
  }
  if(url.pathname==='/admin/customer-settings/' && env.NATIVE_POLICY_SAVE==='enabled')
    return customerSettingsPage(request,env,resolveIdentity,resolveNativeOperatorAssurance);
  const workbench=await handleNativeWorkbench(request,env,resolveIdentity);
  if(workbench)return workbench;
  if (!['GET','HEAD'].includes(request.method)) return json({ error: 'operator_access_required' }, 403);
  if (!page && !summary) return json({ error: 'operator_access_required' }, 403);
  try {
    const user = await resolveIdentity(request, env);
    if (!user?.emailVerified) {
      if (wantsHtml) return entry(user?'verify-email':'sign-in');
      return json({ error: 'verified_login_required' }, 401);
    }
    const owner = user.id === env.OPERATOR_TOTP_OWNER_ID;
    const denied = (state='restricted') => wantsHtml ? entry(state) : json({ error: 'operator_access_required' }, 403);
    if (!owner) return denied();
    const proof = await resolveNativeOperatorAssurance(request, env);
    if (!proof || proof.subject !== user.id) {
      if(!wantsHtml)return denied();
      // Only the verified, configured owner may receive these boolean setup states.
      // Use the same existing native capability service, not a client-supplied ID or privilege.
      const capsResponse=await handleAuth(new Request(env.APP_ORIGIN+'/api/auth/operator-capabilities',{
        method:'GET',headers:request.headers,redirect:'manual'
      }),env);
      if(capsResponse.status===404)return denied('owner-unavailable');
      if(capsResponse.status!==200)return unavailable();
      const caps=await capsResponse.json();
      if(!caps||!['canEnroll','enrollmentPending','enrolled','hasFreshAssurance'].every(k=>typeof caps[k]==='boolean'))return unavailable();
      if(caps.enrolled)return denied('fresh-verification');
      if(caps.enrollmentPending)return denied('setup-pending');
      return denied(caps.canEnroll?'setup-ready':'setup-required');
    }
    const resp = await env.OPERATOR_ACCESS.fetch(new Request('https://operator.internal/authorize-native-dashboard', {
      method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: proof.subject, issuedAt: proof.issuedAt, expiresAt: proof.expiresAt }),
    }));
    const sameProof = current => current && current.subject===proof.subject && current.sessionId===proof.sessionId &&
      current.issuedAt===proof.issuedAt && current.expiresAt===proof.expiresAt;
    if (resp.status!==200) {
      if(resp.status!==403)return unavailable();
      if(wantsHtml && sameProof(await resolveNativeOperatorAssurance(request,env)))return denied('scope-pending');
      return denied();
    }
    const granted = await resp.json();
    if (granted?.subject !== user.id || granted?.action !== 'dashboard.read' || granted?.expiresAt !== proof.expiresAt) return denied();
    // The app and audit store are separate D1 services. Recheck the live app receipt after the audit.
    const stillValid = await resolveNativeOperatorAssurance(request, env);
    if (!sameProof(stillValid)) return denied();
    const data = await readSummary(env.DB);
    return page ? renderNativeAdminDashboard(data, { scopedTools: [...nativeWorkbenchLinks(env),...(env.NATIVE_POLICY_SAVE==='enabled' && env.CUSTOMER_POLICY_ADMIN?.fetch && env.CUSTOMER_POLICY_PUBLICATION==='enabled' ? [{href:'/admin/customer-settings/'}] : [])], head: request.method === 'HEAD' }) : json(data);
  } catch {
    return unavailable();
  }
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
  const mode = env.OPERATOR_MFA_MODE ?? 'access';
  // Select exactly one assurance channel. Never fall back from native to a legacy grant.
  if (mode === 'native-owner') return handleNativeAdmin(request, env, resolveIdentity);
  if (mode !== 'access') return json({ error: 'operator_mode_unavailable' }, 503);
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

  if (path === '/admin' || path === '/admin/') {
    if (!read) return json({ error: 'read_only' }, 405);
    if (!user?.emailVerified) return Response.redirect(env.APP_ORIGIN + '/app/?entry=admin', 303);
    const denial = await authorizeOperator(request, env, user, 'dashboard.read');
    if (denial) {
      if (wantsHtml && denial.status === 403) return renderDeniedHtml();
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
    return renderCustomerDirectoryRead(env.DB, url, true);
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
    if (resp.status === 503) return auditUnavailable(wantsHtml);
    if (resp.status !== 200) return wantsHtml ? renderDeniedHtml() : json({ error: 'operator_access_required' }, 403);
    return renderAuditReadResult(resp, true);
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
    return renderCustomerDirectoryRead(env.DB, url, false);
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
    if (resp.status === 503) return auditUnavailable(false);
    if (resp.status !== 200) return json({ error: 'operator_access_required' }, 403);
    return renderAuditReadResult(resp, false);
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
