// This Worker intentionally has one binding and no shared application imports.
const PUBLIC_ID = /^[a-zA-Z0-9_-]{16,96}$/;
const NOT_STORED = 'no-store, max-age=0';
const REVALIDATE = 'public, no-cache, max-age=0, must-revalidate';
const POLICY = "default-src 'none'; style-src 'self' https: 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' https: data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'";

function failure(request, status, message, extras = {}) {
  return new Response(request.method === 'HEAD' ? null : message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': NOT_STORED,
      'X-Content-Type-Options': 'nosniff',
      ...extras,
    },
  });
}

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Invitation not found | Shubhavele</title>
<style>
  html { background: #f6f2eb; color: #221b19; font-family: system-ui, sans-serif; line-height: 1.5; }
  body { margin: 0; }
  main { box-sizing: border-box; max-width: 34rem; margin: 0 auto; padding: 3rem 1.25rem; overflow-wrap: break-word; }
  .brand { color: #772934; font-weight: 600; margin: 0 0 2rem; }
  h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 0 1rem; }
  @media (max-width: 360px) { h1 { font-size: 1.4rem; } }
  p { margin: 0; }
</style>
</head>
<body>
<main>
  <p class="brand">Shubhavele</p>
  <h1>Invitation not found.</h1>
  <p>Please check the invitation link or ask the person who invited you for the correct link.</p>
</main>
</body>
</html>`;

// Generic transient recovery copy; no identifier, active retry, link or asset.
const TEMPORARILY_UNAVAILABLE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Invitation temporarily unavailable | Shubhavele</title>
<style>
  html { background: #f6f2eb; color: #221b19; font-family: system-ui, sans-serif; line-height: 1.5; }
  body { margin: 0; }
  main { box-sizing: border-box; max-width: 34rem; margin: 0 auto; padding: 3rem 1.25rem; overflow-wrap: break-word; }
  .brand { color: #772934; font-weight: 600; margin: 0 0 2rem; }
  h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 0 1rem; }
  @media (max-width: 480px) { h1 { font-size: 1.4rem; } }
  @media (max-width: 360px) { h1 { font-size: 1.2rem; } }
  p { margin: 0; }
</style>
</head>
<body>
<main>
  <p class="brand">Shubhavele</p>
  <h1>Invitation temporarily unavailable.</h1>
  <p>Wait a moment, then reload this page.</p>
</main>
</body>
</html>`;

function acceptsHtml(request) {
  return (request.headers.get('Accept') || '').split(',').some(range => {
    const [mediaType, ...parameters] = range.split(';').map(part => part.trim().toLowerCase());
    if (mediaType !== 'text/html') return false;
    const weights = parameters.filter(parameter => /^q\s*=/.test(parameter));
    if (weights.length === 0) return true;
    if (weights.length !== 1) return false;
    const value = weights[0].slice(weights[0].indexOf('=') + 1).trim();
    return /^(?:0(?:\.[0-9]{0,3})?|1(?:\.0{0,3})?)$/.test(value) && Number(value) > 0;
  });
}

function notFound(request) {
  return acceptsHtml(request)
    ? failure(request, 404, NOT_FOUND_HTML, { 'Content-Type': 'text/html; charset=utf-8' })
    : failure(request, 404, 'Invitation not found.');
}

function temporarilyUnavailable(request) {
  const extra = { 'Retry-After': '30' };
  return acceptsHtml(request)
    ? failure(request, 503, TEMPORARILY_UNAVAILABLE_HTML, { ...extra, 'Content-Type': 'text/html; charset=utf-8' })
    : failure(request, 503, 'Invitation temporarily unavailable.', extra);
}

function matchingTag(header, etag) {
  if (!header || !etag) return false;
  // Our ETags are hexadecimal R2 ETags; normalize only weak comparison for GET/HEAD.
  return header.split(',').some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag);
}

async function discardBody(object) {
  // R2 streams should be canceled when the representation is discarded.
  await object?.body?.cancel().catch(() => {});
}

// Default-off, deliberately local/test-only carrier. Do not add these
// bindings to a production config. The locked guest freeze is one source file
// with no imports; keep this small disjoint helper standalone.
const CALENDAR_FIRST_KIND = 'calendar-first-live-v1';
function calendarFirstLocalEnabled(request, env) {
  const hostname = new URL(request.url).hostname;
  return env.DELIVERY_ENV === 'local-test' &&
    env.CALENDAR_FIRST_LIVE_VERSION === CALENDAR_FIRST_KIND &&
    ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

// Exact fixed 12-month specialization of the approved pure
// workers/application/hosting-calendar-term.mjs India UTC-shift/month-clamp.
// Separate native parity tests prevent divergence; no other calendar or default.
function calendarFirstCutoff(uploaded) {
  const valid = n => Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000;
  const offset = 330 * 60 * 1000;
  if (!valid(uploaded) || !valid(uploaded + offset)) return null;
  const date = new Date(uploaded + offset);
  const day = date.getUTCDate(), year = date.getUTCFullYear(), month = date.getUTCMonth();
  const last = new Date(date);
  last.setUTCFullYear(year + 1, month + 1, 0);
  date.setUTCDate(1);
  date.setUTCFullYear(year + 1, month, Math.min(day, last.getUTCDate()));
  const cutoff = date.getTime() - offset;
  return valid(cutoff) && cutoff > uploaded ? cutoff : null;
}

async function verifyCalendarFirstObject(object, publicId) {
  const meta = object?.customMetadata;
  const keys = ['calendar', 'generation', 'kind', 'months', 'publicId', 'revisionId', 'sha256'];
  if (!object?.body || !meta || Object.keys(meta).sort().join(',') !== keys.join(',') ||
      meta.kind !== CALENDAR_FIRST_KIND || meta.publicId !== publicId || meta.generation !== '1' ||
      meta.months !== '12' || meta.calendar !== 'Asia/Kolkata' ||
      typeof meta.revisionId !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(meta.revisionId) ||
      typeof meta.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(meta.sha256) ||
      typeof object.version !== 'string' || !object.version ||
      typeof object.httpEtag !== 'string' || !object.httpEtag ||
      !Number.isSafeInteger(object.size) || object.size < 1 || object.size > 512 * 1024) return null;
  const uploaded = object.uploaded?.getTime(), cutoff = calendarFirstCutoff(uploaded);
  if (cutoff === null) return null;
  const escape = v => encodeURIComponent(v).replaceAll('-', '%2D');
  const marker = `<!doctype html>\n<!-- sv:calendar-first:v1:${escape(publicId)}:1:${escape(meta.revisionId)}:12:Asia/Kolkata -->\n`;
  const html = await object.text(), bytes = new TextEncoder().encode(html);
  if (bytes.byteLength !== object.size || !html.startsWith(marker) ||
      !/^<html\b[\s\S]*<\/html>$/i.test(html.slice(marker.length))) return null;
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  // Gate and fresh clock check before ETag handling; never grant a provisional
  // interval or let a conditional request return 304 after this exact cutoff.
  const now = Date.now();
  return digest === meta.sha256 && Number.isSafeInteger(now) && now >= uploaded && now < cutoff ? html : null;
}

// Explicit separate grace marker versions. These are isolated local carriers,
// never a global reinterpretation of historical live or calendar-first markers.
const CALENDAR_FIRST_GRACE_KIND = 'calendar-first-grace-live-v1';
const CALENDAR_FIXED_GRACE_KIND = 'calendar-grace-live-v1';
const CALENDAR_GRACE_POLICY = 'owner-8299948189';
const CALENDAR_GRACE_DAYS = 15;
const CALENDAR_GRACE_SPAN = CALENDAR_GRACE_DAYS * 86400000;
function calendarGuestGraceLocalEnabled(request, env) {
  return env.DELIVERY_ENV === 'local-test' &&
    env.CALENDAR_GUEST_GRACE_VERSION === CALENDAR_FIXED_GRACE_KIND &&
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname);
}
function graceEpoch(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
}
function decimal(value) {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && String(n) === value ? n : null;
}
async function verifyCalendarGraceObject(object, publicId) {
  const meta = object?.customMetadata;
  const first = meta?.kind === CALENDAR_FIRST_GRACE_KIND;
  if (!first && meta?.kind !== CALENDAR_FIXED_GRACE_KIND) return null;
  const keys = (first
    ? ['calendar','generation','graceDays','kind','months','policyRevision','publicId','revisionId','sha256']
    : ['expiresAt','generation','graceDays','guestAccessEndsAt','kind','policyRevision','publicId','revisionId','sha256']).sort();
  if (!object?.body || !meta || Object.keys(meta).sort().join(',') !== keys.join(',') ||
      meta.publicId !== publicId || meta.graceDays !== String(CALENDAR_GRACE_DAYS) || meta.policyRevision !== CALENDAR_GRACE_POLICY ||
      typeof meta.revisionId !== 'string' || meta.revisionId.length<1 || meta.revisionId.length>128 || /[^A-Za-z0-9_.:-]/.test(meta.revisionId) ||
      typeof meta.sha256 !== 'string' || meta.sha256.length!==64 || /[^a-f0-9]/.test(meta.sha256) ||
      typeof object.version !== 'string' || !object.version || typeof object.httpEtag !== 'string' || !object.httpEtag ||
      !Number.isSafeInteger(object.size) || object.size < 1 || object.size > 512 * 1024) return null;
  const generation=decimal(meta.generation),uploaded=object.uploaded?.getTime();
  if (!graceEpoch(uploaded) || generation===null || (first ? generation!==1 || meta.months!=='12' || meta.calendar!=='Asia/Kolkata' : generation<2)) return null;
  const paid=first ? calendarFirstCutoff(uploaded) : decimal(meta.expiresAt);
  if (!graceEpoch(paid) || paid<=uploaded) return null;
  const cutoff=paid+CALENDAR_GRACE_SPAN;
  if (!graceEpoch(cutoff) || cutoff<=paid || (!first && decimal(meta.guestAccessEndsAt)!==cutoff)) return null;
  const escape=v=>encodeURIComponent(v).replaceAll('-', '%2D');
  const identity=first
    ? `sv:calendar-first-grace:v1:${escape(publicId)}:1:${escape(meta.revisionId)}:12:Asia/Kolkata:15:${CALENDAR_GRACE_POLICY}`
    : `sv:calendar-grace:v1:${escape(publicId)}:${generation}:${escape(meta.revisionId)}:${paid}:${cutoff}:15:${CALENDAR_GRACE_POLICY}`;
  const marker=`<!doctype html>\n<!-- ${identity} -->\n`;
  const html=await object.text(),bytes=new TextEncoder().encode(html);
  if(bytes.byteLength!==object.size || !html.startsWith(marker) || !/^<html\b[\s\S]*<\/html>$/i.test(html.slice(marker.length)))return null;
  const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  const now=Date.now();
  // Authoritative marker cutoff precedes conditional response handling.
  return digest===meta.sha256 && graceEpoch(now) && now>=uploaded && now<cutoff ? html : null;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const id = path.match(/^\/i\/([a-zA-Z0-9_-]+)\/?$/)?.[1];
    if (!id || !PUBLIC_ID.test(id)) return notFound(request);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return failure(request, 405, 'Method not allowed.', { Allow: 'GET, HEAD' });
    }

    let object;
    try {
      object = await env.PUBLISHED_HTML.get(`live/${id}/index.html`);
    } catch {
      // Do not cache a transient storage error or expose internal metadata.
      return temporarilyUnavailable(request);
    }
    const meta = object?.customMetadata;
    const generation = Number(meta?.generation);
    const expiresAt = meta?.expiresAt == null ? null : Number(meta.expiresAt);
    let calendarHtml = null;
    if ((meta?.kind === CALENDAR_FIRST_GRACE_KIND || meta?.kind === CALENDAR_FIXED_GRACE_KIND) && calendarGuestGraceLocalEnabled(request, env)) {
      try {
        calendarHtml = await verifyCalendarGraceObject(object, id);
      } catch {
        // Exact opt-in fixture markers fail closed on any malformed observation.
      }
      if (calendarHtml === null) {
        await discardBody(object);
        return notFound(request);
      }
    } else if (meta?.kind === CALENDAR_FIRST_KIND && calendarFirstLocalEnabled(request, env)) {
      try {
        calendarHtml = await verifyCalendarFirstObject(object, id);
      } catch {
        // Unsupported or malformed new local carrier always fails closed.
      }
      if (calendarHtml === null) {
        await discardBody(object);
        return notFound(request);
      }
    } else if (!object || !object.body || meta?.kind !== 'live' || meta?.publicId !== id ||
        !Number.isSafeInteger(generation) || generation < 1 ||
        (expiresAt !== null && (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()))) {
      await discardBody(object);
      return notFound(request);
    }
    const etag = object.httpEtag || (object.etag ? `"${object.etag}"` : null);
    const headers = new Headers({
      'Cache-Control': REVALIDATE,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': POLICY,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    if (etag) headers.set('ETag', etag);
    if (matchingTag(request.headers.get('if-none-match'), etag)) {
      await discardBody(object);
      return new Response(null, { status: 304, headers });
    }
    if (request.method === 'HEAD') {
      await discardBody(object);
      return new Response(null, { status: 200, headers });
    }
    // This endpoint intentionally ignores Range. It serves a complete document.
    return new Response(calendarHtml ?? object.body, { status: 200, headers });
  },
};
