import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStagingGateway} from './gateway.mjs';

const host = 'https://shubhavele-customer-staging.bhaivatech.workers.dev';
test('staging isolation and exact read-only allowlist', async () => {
  let assetCalls = 0;
  let appCalls = 0;
  const env = {APP_ENV:'staging', APP_ORIGIN:host, CASHFREE_MODE:'sandbox',
    ASSETS:{fetch:async () => { assetCalls++; return new Response('test frontend'); }}};
  const app = {fetch:async (req) => { appCalls++; return Response.json(req.url.endsWith('/capabilities')
    ? {password:false,google:false}
    : {checkoutEnabled:false,paymentCheckEnabled:false,sharedPreviewsEnabled:false,sandboxPrice:null}); }};
  const worker = createStagingGateway(app);
  const run = (path, opt={}, binding=env, origin=host) => worker.fetch(new Request(origin + path,opt),binding);
  assert.equal((await run('/api/templates',{},env,'https://shubhavele.life')).status,404);
  assert.equal((await run('/api/templates',{},{...env,APP_ENV:'production'})).status,404);
  assert.equal((await run('/api/templates',{},{...env,CASHFREE_CLIENT_ID:'synthetic-blocked'})).status,404);
  assert.equal((await run('/api/auth/sign-up/email',{method:'POST'})).status,403);
  for(const path of ['/api/auth/get-session','/api/invitations','/preview/a','/share-preview/a','/i/a']){
    assert.equal((await run(path)).status,503);
  }
  for(const path of ['/api/auth/capabilities','/api/templates']){
    const r=await run(path);
    assert.equal(r.status,200);assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');
  }
  const frontend=await run('/app/');
  assert.equal(await frontend.text(),'test frontend');
  assert.equal(frontend.headers.get('cache-control'),'no-store');
  const head=await run('/i/a',{method:'HEAD'});assert.equal(await head.text(),'');
  assert.equal(appCalls,2);assert.equal(assetCalls,1);
});

test('unexpected owner or payment flags fail closed rather than advertise checkout', async () => {
  const env = {APP_ENV:'staging', APP_ORIGIN:host, CASHFREE_MODE:'sandbox'};
  const w = createStagingGateway({fetch:async () => Response.json({password:true, google:false})});
  const r = await w.fetch(new Request(host + '/api/auth/capabilities'), env);
  assert.equal(r.status,503);
  assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow');
});

function closedGateway(t) {
  const unexpected = [];
  const rejectCall = (target) => () => {
    unexpected.push(target);
    assert.fail(`${target} must not be used by the closed staging gateway`);
  };
  t.mock.method(globalThis, 'fetch', rejectCall('outbound fetch'));
  const env = {
    APP_ENV: 'staging', APP_ORIGIN: host, CASHFREE_MODE: 'sandbox',
    DB: new Proxy({}, { get: rejectCall('D1') }),
    ASSETS: { fetch: rejectCall('static assets') },
  };
  const gateway = createStagingGateway({ fetch: rejectCall('customer application') });
  return {
    request: (path, { method = 'GET', origin = host, overrides = {} } = {}) =>
      gateway.fetch(new Request(`${origin}${path}`, { method }), { ...env, ...overrides }),
    verifyNoCalls: () => assert.deepEqual(unexpected, []),
  };
}

async function assertClosed(response, status, method, path) {
  const label = `${method} ${path}`;
  assert.equal(response.status, status, label);
  assert.equal(response.headers.get('cache-control'), 'no-store', label);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow', label);
  if (method === 'HEAD') assert.equal(await response.text(), '', label);
}

test('rejects 35 staging writes and preflights without reaching App, D1, assets, or outbound fetch', async (t) => {
  const gateway = closedGateway(t);
  const paths = [
    '/app/', '/api/auth/capabilities', '/api/templates', '/api/webhooks/cashfree',
    '/preview/fixture', '/share-preview/fixture', '/i/fixture',
  ];
  for (const path of paths) {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      await assertClosed(await gateway.request(path, { method }), 403, method, path);
    }
  }
  gateway.verifyNoCalls();
});

test('holds 20 GET and HEAD requests on closed API, checkout, preview, and guest surfaces', async (t) => {
  const gateway = closedGateway(t);
  const paths = [
    '/api', '/api/', '/api/orders/shv_fixture', '/api/auth/callback/google',
    '/api/auth/capabilities/', '/api/templates/', '/preview', '/share-preview', '/i',
    '/i/published-fixture',
  ];
  for (const path of paths) {
    for (const method of ['GET', 'HEAD']) {
      await assertClosed(await gateway.request(path, { method }), 503, method, path);
    }
  }
  gateway.verifyNoCalls();
});

test('fails closed for each of six accidental provider or price settings', async (t) => {
  const gateway = closedGateway(t);
  for (const key of [
    'CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET', 'PAYMENT_PRICE_PAISA',
    'AUTH_EMAIL_MODE', 'GOOGLE_CLIENT_ID', 'RESEND_API_KEY',
  ]) {
    const response = await gateway.request('/api/templates', {
      overrides: { [key]: 'synthetic-nonempty' },
    });
    await assertClosed(response, 404, 'GET', `/api/templates with ${key}`);
  }
  gateway.verifyNoCalls();
});

test('does not forward metadata requests on a different hostname or insecure scheme', async (t) => {
  const gateway = closedGateway(t);
  for (const origin of [
    host.replace('shubhavele-customer-staging', 'unintended-test'),
    host.replace('https:', 'http:'),
  ]) {
    const response = await gateway.request('/api/templates', { origin });
    await assertClosed(response, 404, 'GET', `${origin}/api/templates`);
  }
  gateway.verifyNoCalls();
});

test('research, readiness and sitemap requests stop before static assets', async () => {
  const worker = createStagingGateway(null);
  const env = {
    APP_ENV:'staging', APP_ORIGIN:host, CASHFREE_MODE:'sandbox',
    ASSETS:{fetch(){ assert.fail('Unexpected asset request'); }},
  };
  for (const method of ['GET','HEAD']) {
    for (const path of ['/research', '/research/competitors/', '/Research/competitors/index.html',
      '/%72esearch/competitors/', '/product-readiness/', '/sitemap.xml']) {
      const response = await worker.fetch(new Request(host + path, {method}), env);
      assert.equal(response.status,404,path);
      assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow');
      if (method === 'HEAD') assert.equal(await response.text(),'');
    }
  }
});
