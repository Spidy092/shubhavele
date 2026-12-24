import { STAGING_ORIGIN as TEST_ORIGIN } from '../../src/lib/public-site-target.mjs';
const probePaths = new Set(['/api/auth/capabilities', '/api/templates']);
const blockedRoots = ['/api', '/preview', '/share-preview', '/i'];

function lockdown(response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}
function status(code, error, method) {
  const result = Response.json({error}, {status: code});
  return lockdown(method === 'HEAD' ? new Response(null, result) : result);
}

export function createStagingGateway(app) {
  return {
    async fetch(request, env, ctx) {
      const { origin, pathname } = new URL(request.url);
      const method = request.method;
      // This is intentionally not a general deployment entry point. Phase one
      // can show synthetic static pages and read two public readiness APIs only.
      if (origin !== TEST_ORIGIN || env.APP_ORIGIN !== TEST_ORIGIN ||
          env.APP_ENV !== 'staging' || env.CASHFREE_MODE !== 'sandbox' ||
          env.CASHFREE_CLIENT_ID || env.CASHFREE_CLIENT_SECRET || env.PAYMENT_PRICE_PAISA ||
          env.AUTH_EMAIL_MODE || env.GOOGLE_CLIENT_ID || env.RESEND_API_KEY) {
        return status(404, 'not_found', method);
      }
      if (method !== 'GET' && method !== 'HEAD') return status(403, 'test_writes_disabled', method);
      const segments = pathname.split('/').filter(Boolean);
      let root;
      try {
        root = decodeURIComponent(segments[0] ?? '').toLowerCase();
      } catch {
        return status(404, 'not_found', method);
      }
      if (/^(research|product-readiness)([./\\]|$)/.test(root) || root === 'sitemap.xml') {
        return status(404, 'not_found', method);
      }
      if (probePaths.has(pathname)) {
        const out = await app.fetch(new Request(request.url, {method:'GET'}), env, ctx);
        if (!out.ok) return status(503, 'test_readiness_unavailable', method);
        const flags = await out.clone().json().catch(() => null);
        const safe = pathname === '/api/auth/capabilities'
          ? flags?.password === false && flags?.google === false
          : flags?.checkoutEnabled === false && flags?.paymentCheckEnabled === false
            && flags?.sharedPreviewsEnabled === false && flags?.sandboxPrice === null;
        if (!safe) return status(503, 'test_readiness_disabled', method);
        return lockdown(method === 'HEAD' ? new Response(null, out) : out);
      }
      if (blockedRoots.some(root => pathname === root || pathname.startsWith(root + '/'))) {
        return status(503, 'test_feature_not_connected', method);
      }
      if (!env.ASSETS) return status(503, 'test_assets_not_connected', method);
      return lockdown(await env.ASSETS.fetch(request));
    }
  };
}
