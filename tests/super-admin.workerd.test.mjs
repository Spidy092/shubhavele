import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

// Isolated issuer and verification key for this suite only. No provider or live MFA is exercised.
const fixtureIssuer = 'https://operator-fixture.cloudflareaccess.com';
const fixtureAudience = 'fixture-operator-app';
const pair = await generateKeyPair('RS256');
const fixtureJwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
async function edgeToken(email) {
  return new SignJWT({ type: 'app', email }).setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(fixtureIssuer).setAudience(fixtureAudience).setSubject('fixture-' + email)
    .setIssuedAt().setExpirationTime('5m').sign(pair.privateKey);
}
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createApp } from '../workers/application/index.mjs';
import { createOperatorAccessWorker } from '../workers/operator-access/index.mjs';

const ORIGIN = 'https://shubhavele.life';
const sha256Hex = async (value) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

async function execSqlFile(db, filePath) {
  const sql = await fs.readFile(filePath, 'utf8');
  // Execute triggers intact: split only outside BEGIN...END blocks.
  const statements = [];
  let buf = '';
  let inTrigger = false;
  for (const line of sql.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line + '\n';
    if (/\bBEGIN\b/i.test(trimmed)) inTrigger = true;
    if (inTrigger && /\bEND\s*;$/i.test(trimmed)) {
      statements.push(buf.trim());
      buf = '';
      inTrigger = false;
    } else if (!inTrigger && trimmed.endsWith(';')) {
      statements.push(buf.trim());
      buf = '';
    }
  }
  if (buf.trim()) statements.push(buf.trim());
  for (const stmt of statements) {
    await db.prepare(stmt).run();
  }
}

async function setup(t, { appEnvOverrides = {}, nowRef = { value: Date.now() } } = {}) {
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (resource, init) => {
    if (String(resource?.url || resource) === fixtureIssuer + '/cdn-cgi/access/certs') {
      return Promise.resolve(Response.json({ keys: [fixtureJwk] }));
    }
    return originalFetch(resource, init);
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'super-admin-test',
          modules: true,
          compatibilityDate: '2026-12-01',
          script: 'export default {fetch(){return new Response()}}',
          d1Databases: ['APP_DB', 'OP_DB'],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());

  const appDb = await mf.getD1Database('APP_DB', 'super-admin-test');
  const opDb = await mf.getD1Database('OP_DB', 'super-admin-test');

  for (const name of (await fs.readdir('workers/application/migrations')).sort()) {
    await execSqlFile(appDb, 'workers/application/migrations/' + name);
  }
  await execSqlFile(opDb, 'workers/operator-access/migrations/0001_operator_access.sql');

  // Seed fictional accounts in app DB (zero default operators in opDb).
  await appDb
    .prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('cust-1', 'Sample Customer', 'customer@example.test', 1, 1000, 1000)
    .run();
  await appDb
    .prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('wild_1', 'Wildcard User', 'wild_test%1@example.test', 1, 2000, 2000)
    .run();
  await appDb
    .prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('op-1', 'Operator One', 'operator@example.test', 1, 3000, 3000)
    .run();
  await appDb
    .prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('op-2', 'Operator Two', 'operator2@example.test', 1, 4000, 4000)
    .run();
  await appDb
    .prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)')
    .bind('unverified-1', 'Unverified', 'unverified@example.test', 0, 5000, 5000)
    .run();

  const opWorker = createOperatorAccessWorker({ nowFn: () => nowRef.value });
  const studioCalls = [];
  const studioBinding = {
    async fetch(req) {
      studioCalls.push({ method: req.method, url: req.url, hasAccessJwt: req.headers.has('cf-access-jwt-assertion') });
      return Response.json({ ok: true, delegatedPath: new URL(req.url).pathname });
    },
  };
  const opBinding = {
    async fetch(req) {
      return opWorker.fetch(req, { DB: opDb });
    },
  };

  const identityMap = new Map([
    ['tok-cust', { id: 'cust-1', email: 'customer@example.test', emailVerified: true }],
    ['tok-op1', { id: 'op-1', email: 'operator@example.test', emailVerified: true }],
    ['tok-op2', { id: 'op-2', email: 'operator2@example.test', emailVerified: true }],
    ['tok-unverified', { id: 'unverified-1', email: 'unverified@example.test', emailVerified: false }],
  ]);

  const app = createApp({
    getIdentity: async (req) => {
      const cookie = req.headers.get('cookie') || '';
      const m = cookie.match(/__Secure-better-auth\.session_token=([^;]+)/);
      return m ? identityMap.get(m[1]) ?? null : null;
    },
  });

  const env = {
    DB: appDb,
    APP_ENV: 'production',
    APP_ORIGIN: ORIGIN,
    APP_PRIMARY_HOST_TARGET: 'apex-primary',
    SUPER_ADMIN_ENABLED: 'true',
    OPERATOR_ACCESS: opBinding,
    ACCESS_ISSUER: fixtureIssuer, ACCESS_AUD: fixtureAudience,
    STUDIO: studioBinding,
    ...appEnvOverrides,
  };

  const enrollOperator = async (subject, { mfaEnrolled = true, active = 1 } = {}) => {
    await opDb
      .prepare('INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,?,?,?,?,?)')
      .bind(subject, 'super_admin', active, mfaEnrolled ? nowRef.value : null, 'owner-cli', nowRef.value)
      .run();
  };

  const grant = async (subject, action, sessionToken, { mfaVerified = 1, expiresAt = nowRef.value + 60_000, revoked = 0 } = {}) => {
    const digest = await sha256Hex(sessionToken);
    await opDb
      .prepare('INSERT INTO operator_grants(id,subject,action,session_digest,mfa_verified,issued_by,issued_at,expires_at,revoked) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(subject,action,session_digest) DO UPDATE SET mfa_verified=excluded.mfa_verified, expires_at=excluded.expires_at, revoked=excluded.revoked')
      .bind(crypto.randomUUID(), subject, action, digest, mfaVerified, 'owner-cli', nowRef.value, expiresAt, revoked)
      .run();
  };

  const req = async (path, { method = 'GET', token, origin = ORIGIN, accept = 'application/json', body, edgeEmail, extraHeaders = {} } = {}) => {
    const headers = new Headers({ Accept: accept, 'cf-access-jwt-assertion': await edgeToken(edgeEmail || identityMap.get(token)?.email || 'operator@example.test'), ...extraHeaders });
    if (token) headers.set('Cookie', `__Secure-better-auth.session_token=${token}`);
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('Origin', origin);
      headers.set('Content-Type', 'application/json');
    }
    return app.fetch(
      new Request(ORIGIN + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
      env,
    );
  };

  return { appDb, opDb, opWorker, studioCalls, env, req, enrollOperator, grant, nowRef };
}

test('Super Admin stays completely disabled when SUPER_ADMIN_ENABLED is unset or dev bypasses exist', async (t) => {
  const s = await setup(t, { appEnvOverrides: { SUPER_ADMIN_ENABLED: undefined } });
  const r = await s.req('/admin/', { accept: 'text/html' });
  assert.equal(r.status, 401); // falls through to ordinary auth gate, not /admin/
  const r2 = await s.req('/api/super-admin/summary');
  assert.equal(r2.status, 401);

  for (const bypass of [{ AUTH_LOCAL_DEV: 'true' }, { TEST_COMMERCE: 'enabled' }, { AUTH_EMAIL_MODE: 'capture' }]) {
    const b = await setup(t, { appEnvOverrides: bypass });
    assert.equal((await b.req('/api/super-admin/summary')).status, 401);
  }
});

test('OPERATOR_ACCESS fails closed for customers, unverified accounts, missing MFA, expired grants, wrong sessions, and wrong hostnames', async (t) => {
  const s = await setup(t);

  // Unauthenticated browser redirects to /app/?entry=admin
  const unauth = await s.req('/admin/', { accept: 'text/html' });
  assert.equal(unauth.status, 303);
  assert.equal(unauth.headers.get('location'), ORIGIN + '/app/?entry=admin');

  // Unverified user redirects on /admin/ and gets 401 on API
  assert.equal((await s.req('/admin/', { token: 'tok-unverified', accept: 'text/html' })).status, 303);
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-unverified' })).status, 401);

  // Ordinary customer denied on HTML (clean 403 page) and API (JSON 403)
  const custHtml = await s.req('/admin/', { token: 'tok-cust', accept: 'text/html' });
  assert.equal(custHtml.status, 403);
  assert.match(await custHtml.text(), /Access restricted/);
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-cust' })).status, 403);
  assert.equal((await s.req('/api/team/studios', { method: 'POST', token: 'tok-cust', body: {} })).status, 403);
  assert.equal(s.studioCalls.length, 0);

  // Enrolled operator without MFA enrollment timestamp is denied even with a grant
  await s.enrollOperator('op-2', { mfaEnrolled: false });
  await s.grant('op-2', 'dashboard.read', 'tok-op2', { mfaVerified: 1 });
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op2' })).status, 403);

  // Enrolled operator with MFA
  await s.enrollOperator('op-1', { mfaEnrolled: true });

  // mfa_verified = 0 denied
  await s.grant('op-1', 'dashboard.read', 'tok-op1', { mfaVerified: 0 });
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  // Valid grant for wrong session token denied
  await s.grant('op-1', 'dashboard.read', 'different-session-token', { mfaVerified: 1 });
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  // Valid grant with matching session token allowed
  await s.grant('op-1', 'dashboard.read', 'tok-op1', { mfaVerified: 1, expiresAt: s.nowRef.value + 5000 });
  const ok = await s.req('/api/super-admin/summary', { token: 'tok-op1' });
  assert.equal(ok.status, 200);
  const summary = await ok.json();
  assert.equal(summary.customers, 5);
  assert.equal(summary.verifiedCustomers, 4);

  // HTML dashboard renders safely
  const dash = await s.req('/admin/', { token: 'tok-op1', accept: 'text/html' });
  assert.equal(dash.status, 200);
  assert.match(await dash.text(), /Operational summary/);

  assert.equal((await s.req('/admin/customers/', { token: 'tok-op1', accept: 'text/html' })).status, 403);
  assert.equal((await s.req('/admin/audit/', { token: 'tok-op1', accept: 'text/html' })).status, 403);
  assert.equal((await s.req('/admin/mfa/verify', { method:'POST', token:'tok-op1', body:{code:'123456'} })).status,404);
  // Action-specific scope: dashboard.read does NOT grant customer.read, audit.read, studio.manage, or operator.revoke
  assert.equal((await s.req('/api/super-admin/customers', { token: 'tok-op1' })).status, 403);
  assert.equal((await s.req('/api/super-admin/audit', { token: 'tok-op1' })).status, 403);
  assert.equal((await s.req('/api/team/studios', { method: 'POST', token: 'tok-op1', body: {} })).status, 403);
  assert.equal((await s.req('/api/super-admin/operators/revoke', { method: 'POST', token: 'tok-op1', body: { target: 'op-2' } })).status, 403);

  // Expired grant denied once clock advances
  s.nowRef.value += 10_000;
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  // Direct non-internal hostname to OPERATOR_ACCESS rejected
  const badHost = await s.opWorker.fetch(new Request('https://evil.example/authorize', { method: 'POST' }), { DB: s.opDb });
  assert.equal(badHost.status, 404);
});

test('Super Admin customer search escapes LIKE wildcards, delegates Studio team cleanly, enforces CSRF, audits immutably, and supports revocation', async (t) => {
  const s = await setup(t);
  await s.enrollOperator('op-1');
  await s.enrollOperator('op-2');
  await s.grant('op-1', 'customer.read', 'tok-op1');
  await s.grant('op-1', 'audit.read', 'tok-op1');
  await s.grant('op-1', 'studio.manage', 'tok-op1');
  await s.grant('op-1', 'operator.revoke', 'tok-op1');
  await s.grant('op-2', 'dashboard.read', 'tok-op2');

  // LIKE wildcard '%' must match literal '%' only, not all 5 customers
  const wild = await s.req('/api/super-admin/customers?q=%25', { token: 'tok-op1' });
  assert.equal(wild.status, 200);
  const wildData = await wild.json();
  assert.equal(wildData.customers.length, 1);
  assert.equal(wildData.customers[0].id, 'wild_1');

  const view = await s.req('/admin/customers/?q=%25', { token: 'tok-op1', accept: 'text/html' });
  assert.equal(view.status,200); assert.match(view.headers.get('cache-control'),/private, no-store/);
  assert.match(view.headers.get('content-security-policy'), /default-src 'none'/);
  const content = await view.text();
  assert.match(content,/wild_test%1@example\.test/);
  assert.doesNotMatch(content,/customer@example\.test/);
  assert.match(content,/name="q" maxlength="80" value="%"/);
  await s.appDb.prepare("UPDATE user SET email=? WHERE id='wild_1'").bind('fixture<em>encoded@example.test').run();
  const escaped = await (await s.req('/admin/customers/?q=fixture', { token:'tok-op1', accept:'text/html' })).text();
  assert.match(escaped,/fixture&lt;em&gt;encoded@example\.test/); assert.doesNotMatch(escaped,/<em>encoded/);
  const auditHtml = await s.req('/admin/audit/', { token:'tok-op1', accept:'text/html' });
  assert.equal(auditHtml.status,200); assert.match(await auditHtml.text(),/Operator audit log/);
  // CSRF origin required for mutations
  const badOrigin = await s.req('/api/team/studios', { method: 'POST', token: 'tok-op1', origin: 'https://evil.example', body: {} });
  assert.equal(badOrigin.status, 403);

  // Studio delegation strips cf-access-jwt-assertion header
  const delegated = await s.req('/api/team/studios', {
    method: 'POST',
    token: 'tok-op1',
    body: { name: 'Test' },
  });
  assert.equal(delegated.status, 200);
  assert.equal(s.studioCalls.length, 1);
  assert.equal(s.studioCalls[0].hasAccessJwt, false);

  // Audit log returns immutable entries
  const auditResp = await s.req('/api/super-admin/audit', { token: 'tok-op1' });
  assert.equal(auditResp.status, 200);
  const { events } = await auditResp.json();
  assert.ok(events.length >= 2);

  // SQL triggers prevent UPDATE or DELETE on operator_audit_log
  await assert.rejects(() => s.opDb.prepare("UPDATE operator_audit_log SET reason='tampered' WHERE id=1").run());
  await assert.rejects(() => s.opDb.prepare('DELETE FROM operator_audit_log WHERE id=1').run());

  // Op-2 works before revocation
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op2' })).status, 200);

  // Op-1 revokes op-2
  const revoke = await s.req('/api/super-admin/operators/revoke', {
    method: 'POST',
    token: 'tok-op1',
    body: { target: 'op-2', revokeSubject: true, reason: 'rotation' },
  });
  assert.equal(revoke.status, 200);
  assert.equal((await revoke.json()).subjectDeactivated, true);

  // Op-2 immediately denied afterwards
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op2' })).status, 403);
});

test('REQUIRE_CLOUDFLARE_ACCESS=true enforces Access JWT fail-closed', async (t) => {
  const s = await setup(t, { appEnvOverrides: { REQUIRE_CLOUDFLARE_ACCESS: 'true', ACCESS_AUD: undefined } });
  await s.enrollOperator('op-1');
  await s.grant('op-1', 'dashboard.read', 'tok-op1');
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);
});

test('operator requires the same verified Access and app identity and an effective session grant', async (t) => {
  const s = await setup(t);
  await s.enrollOperator('op-1');
  await s.grant('op-1', 'dashboard.read', 'tok-op1');
  const path = '/api/super-admin/summary';
  assert.equal((await s.req(path, { token: 'tok-op1', edgeEmail: 'another@example.test' })).status, 403);
  assert.equal((await s.req(path, { token: 'tok-op1', extraHeaders: { 'cf-access-jwt-assertion': '' } })).status, 403);
  await s.opDb.prepare('UPDATE operator_grants SET issued_at=? WHERE subject=?').bind(s.nowRef.value+5000,'op-1').run();
  assert.equal((await s.req(path, { token: 'tok-op1' })).status, 403);
  s.nowRef.value += 5001;
  assert.equal((await s.req(path, { token: 'tok-op1' })).status, 200);
});
test('allowed reads stop on unavailable audit storage; revocation and its audit commit together', async (t) => {
  const s = await setup(t);
  await s.enrollOperator('op-1');
  await s.enrollOperator('op-2');
  await s.grant('op-1','dashboard.read','tok-op1');
  await s.grant('op-1','operator.revoke','tok-op1');
  await s.grant('op-2','dashboard.read','tok-op2');
  await s.opDb.prepare("CREATE TRIGGER fixture_audit_outage BEFORE INSERT ON operator_audit_log WHEN NEW.event_type='authorize_allow' BEGIN SELECT RAISE(ABORT, 'synthetic-write-outage'); END;").run();
  assert.equal((await s.req('/api/super-admin/summary', { token:'tok-op1' })).status,503);
  await s.opDb.prepare('DROP TRIGGER fixture_audit_outage').run();
  await s.opDb.prepare("CREATE TRIGGER fixture_revocation_outage BEFORE INSERT ON operator_audit_log WHEN NEW.event_type='subject_revoked' BEGIN SELECT RAISE(ABORT, 'synthetic-write-outage'); END;").run();
  const revoke=()=>s.req('/api/super-admin/operators/revoke',{ method:'POST',token:'tok-op1',body:{target:'op-2',revokeSubject:true,reason:'rotation'} });
  assert.equal((await revoke()).status,503);
  assert.equal((await s.opDb.prepare("SELECT active FROM operator_subjects WHERE subject='op-2'").first()).active,1);
  assert.equal((await s.opDb.prepare("SELECT revoked FROM operator_grants WHERE subject='op-2'").first()).revoked,0);
  await s.opDb.prepare('DROP TRIGGER fixture_revocation_outage').run();
  assert.equal((await revoke()).status,200);
  assert.equal((await s.opDb.prepare("SELECT COUNT(*) AS n FROM operator_audit_log WHERE event_type='subject_revoked' AND target_subject='op-2'").first()).n,1);
});
