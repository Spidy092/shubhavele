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

function matchingTag(header, etag) {
  if (!header || !etag) return false;
  // Our ETags are hexadecimal R2 ETags; normalize only weak comparison for GET/HEAD.
  return header.split(',').some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag);
}

async function discardBody(object) {
  // R2 streams should be canceled when the representation is discarded.
  await object?.body?.cancel().catch(() => {});
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const id = path.match(/^\/i\/([a-zA-Z0-9_-]+)\/?$/)?.[1];
    if (!id || !PUBLIC_ID.test(id)) return failure(request, 404, 'Invitation not found.');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return failure(request, 405, 'Method not allowed.', { Allow: 'GET, HEAD' });
    }

    let object;
    try {
      object = await env.PUBLISHED_HTML.get(`live/${id}/index.html`);
    } catch {
      // Do not cache a transient storage error or expose internal metadata.
      return failure(request, 503, 'Invitation temporarily unavailable.', { 'Retry-After': '30' });
    }
    const meta = object?.customMetadata;
    const generation = Number(meta?.generation);
    const expiresAt = meta?.expiresAt == null ? null : Number(meta.expiresAt);
    if (!object || !object.body || meta?.kind !== 'live' || meta?.publicId !== id ||
        !Number.isSafeInteger(generation) || generation < 1 ||
        (expiresAt !== null && (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()))) {
      await discardBody(object);
      return failure(request, 404, 'Invitation not found.');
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
    return new Response(object.body, { status: 200, headers });
  },
};
