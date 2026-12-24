import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createApp } from '../workers/application/index.mjs';
import { createOperatorAccessWorker } from '../workers/operator-access/index.mjs';
import {
  base32Decode,
  computeTotpCode,
  decryptTotpSecret,
  encryptTotpSecret,
} from '../workers/operator-access/totp.mjs';

// Isolated issuer and verification key for this suite only. No provider or live MFA is exercised.
const fixtureIssuer = 'https://operator-fixture.cloudflareaccess.com';
const fixtureAudience = 'fixture-operator-app';
const pair = await generateKeyPair('RS256');
const fixtureJwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
async function edgeToken(email) {
  return new SignJWT({ type: 'app', email })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(fixtureIssuer)
    .setAudience(fixtureAudience)
    .setSubject('fixture-' + email)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(pair.privateKey);
}

const ORIGIN = 'https://shubhavele.life';
const TEST_BASE32_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // RFC 6238 Appendix B test secret
const TEST_KEY_B64 = Buffer.alloc(32, 0x42).toString('base64');

const sha256Hex = async (value) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

async function execSqlFile(db, filePath) {
  const sql = await fs.readFile(filePath, 'utf8');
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

async function setup(t, { appEnvOverrides = {}, opEnvOverrides = {}, nowRef = { value: Date.now() } } = {}) {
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
  for (const name of (await fs.readdir('workers/operator-access/migrations')).sort()) {
    await execSqlFile(opDb, 'workers/operator-access/migrations/' + name);
  }

  await appDb.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind('cust-1', 'Sample Customer', 'customer@example.test', 1, 1000, 1000).run();
  await appDb.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind('wild_1', 'Wildcard User', 'wild_test%1@example.test', 1, 2000, 2000).run();
  await appDb.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind('op-1', 'Operator One', 'operator@example.test', 1, 3000, 3000).run();
  await appDb.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind('op-2', 'Operator Two', 'operator2@example.test', 1, 4000, 4000).run();
  await appDb.prepare('INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind('unverified-1', 'Unverified', 'unverified@example.test', 0, 5000, 5000).run();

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
      return opWorker.fetch(req, { DB: opDb, OPERATOR_TOTP_KEY: TEST_KEY_B64, ...opEnvOverrides });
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
    ACCESS_ISSUER: fixtureIssuer,
    ACCESS_AUD: fixtureAudience,
    STUDIO: studioBinding,
    ...appEnvOverrides,
  };

  const enrollOperator = async (subject, { mfaEnrolled = true, active = 1, scopes = [], totpSecret = null } = {}) => {
    await opDb
      .prepare('INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,?,?,?,?,?)')
      .bind(subject, 'super_admin', active, mfaEnrolled ? nowRef.value : null, 'owner-cli', nowRef.value)
      .run();
    for (const action of scopes) {
      await opDb
        .prepare('INSERT INTO operator_subject_scopes(subject,action,granted_by,granted_at) VALUES(?,?,?,?)')
        .bind(subject, action, 'owner-cli', nowRef.value)
        .run();
    }
    if (totpSecret) {
      const enc = await encryptTotpSecret(totpSecret, TEST_KEY_B64);
      await opDb
        .prepare('INSERT INTO operator_mfa_state(subject,totp_secret_enc,updated_at) VALUES(?,?,?)')
        .bind(subject, enc, nowRef.value)
        .run();
    }
  };

  const grant = async (subject, action, sessionToken, { mfaVerified = 1, expiresAt = nowRef.value + 60_000, revoked = 0 } = {}) => {
    const digest = await sha256Hex(sessionToken);
    await opDb
      .prepare('INSERT INTO operator_grants(id,subject,action,session_digest,mfa_verified,issued_by,issued_at,expires_at,revoked) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(subject,action,session_digest) DO UPDATE SET mfa_verified=excluded.mfa_verified, expires_at=excluded.expires_at, revoked=excluded.revoked')
      .bind(crypto.randomUUID(), subject, action, digest, mfaVerified, 'owner-cli', nowRef.value, expiresAt, revoked)
      .run();
  };

  const req = async (path, { method = 'GET', token, origin = ORIGIN, accept = 'application/json', body, rawBody, contentType, edgeEmail, extraHeaders = {} } = {}) => {
    const headers = new Headers({
      Accept: accept,
      'cf-access-jwt-assertion': await edgeToken(edgeEmail || identityMap.get(token)?.email || 'operator@example.test'),
      ...extraHeaders,
    });
    if (token) headers.set('Cookie', `__Secure-better-auth.session_token=${token}`);
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('Origin', origin);
      headers.set('Content-Type', contentType || 'application/json');
    }
    return app.fetch(
      new Request(ORIGIN + path, {
        method,
        headers,
        body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
      }),
      env,
    );
  };

  return { appDb, opDb, opWorker, studioCalls, env, req, enrollOperator, grant, nowRef };
}

test('RFC 6238 TOTP helper matches standard vector and AES-GCM rejects wrong key', async () => {
  const code = await computeTotpCode(base32Decode(TEST_BASE32_SECRET), 1);
  assert.equal(code, '287082');
  const enc = await encryptTotpSecret(TEST_BASE32_SECRET, TEST_KEY_B64);
  assert.ok(enc.startsWith('v1:'));
  assert.equal(await decryptTotpSecret(enc, TEST_KEY_B64), TEST_BASE32_SECRET);
  assert.equal(await decryptTotpSecret(enc, Buffer.alloc(32, 0x99).toString('base64')), null);
});

test('Super Admin stays completely disabled when SUPER_ADMIN_ENABLED is unset or dev bypasses exist', async (t) => {
  const s = await setup(t, { appEnvOverrides: { SUPER_ADMIN_ENABLED: undefined } });
  assert.equal((await s.req('/admin/', { accept: 'text/html' })).status, 401);
  assert.equal((await s.req('/api/super-admin/summary')).status, 401);

  for (const bypass of [{ AUTH_LOCAL_DEV: 'true' }, { TEST_COMMERCE: 'enabled' }, { AUTH_EMAIL_MODE: 'capture' }]) {
    const b = await setup(t, { appEnvOverrides: bypass });
    assert.equal((await b.req('/api/super-admin/summary')).status, 401);
  }
});

test('OPERATOR_ACCESS fails closed for customers, unverified accounts, missing MFA, expired grants, wrong sessions, and wrong hostnames', async (t) => {
  const s = await setup(t);
  const unauth = await s.req('/admin/', { accept: 'text/html' });
  assert.equal(unauth.status, 303);
  assert.equal(unauth.headers.get('location'), ORIGIN + '/app/?entry=admin');
  assert.equal((await s.req('/admin/', { token: 'tok-unverified', accept: 'text/html' })).status, 303);
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-unverified' })).status, 401);

  const custHtml = await s.req('/admin/', { token: 'tok-cust', accept: 'text/html' });
  assert.equal(custHtml.status, 303);
  assert.equal(custHtml.headers.get('location'), ORIGIN + '/admin/mfa/');
  assert.equal((await s.req('/admin/customers/', { token: 'tok-cust', accept: 'text/html' })).status, 403);
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-cust' })).status, 403);
  assert.equal((await s.req('/api/team/studios', { method: 'POST', token: 'tok-cust', body: {} })).status, 403);
  assert.equal(s.studioCalls.length, 0);

  await s.enrollOperator('op-2', { mfaEnrolled: false });
  await s.grant('op-2', 'dashboard.read', 'tok-op2', { mfaVerified: 1 });
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op2' })).status, 403);

  await s.enrollOperator('op-1', { mfaEnrolled: true });
  await s.grant('op-1', 'dashboard.read', 'tok-op1', { mfaVerified: 0 });
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  await s.grant('op-1', 'dashboard.read', 'different-session-token', { mfaVerified: 1 });
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  await s.grant('op-1', 'dashboard.read', 'tok-op1', { mfaVerified: 1, expiresAt: s.nowRef.value + 5000 });
  const ok = await s.req('/api/super-admin/summary', { token: 'tok-op1' });
  assert.equal(ok.status, 200);
  const summary = await ok.json();
  assert.equal(summary.customers, 5);
  assert.equal(summary.verifiedCustomers, 4);

  assert.equal((await s.req('/api/super-admin/customers', { token: 'tok-op1' })).status, 403);
  assert.equal((await s.req('/api/super-admin/audit', { token: 'tok-op1' })).status, 403);
  assert.equal((await s.req('/api/team/studios', { method: 'POST', token: 'tok-op1', body: {} })).status, 403);
  assert.equal((await s.req('/api/super-admin/operators/revoke', { method: 'POST', token: 'tok-op1', body: { target: 'op-2' } })).status, 403);

  s.nowRef.value += 10_000;
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  const badHost = await s.opWorker.fetch(new Request('https://evil.example/authorize', { method: 'POST' }), { DB: s.opDb });
  assert.equal(badHost.status, 404);
});

test('Interactive TOTP MFA mints scoped session-bound grants atomically, blocks replay/lockout, renders HTML UI, and locks cleanly', async (t) => {
  const s = await setup(t);
  await s.enrollOperator('op-1', {
    scopes: ['dashboard.read', 'customer.read', 'audit.read'],
    totpSecret: TEST_BASE32_SECRET,
  });

  assert.equal((await s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-cust', body: { code: '000000' } })).status, 403);
  const mfaPage = await s.req('/admin/mfa/', { token: 'tok-op1', accept: 'text/html' });
  assert.equal(mfaPage.status, 200);
  assert.match(await mfaPage.text(), /Verify authenticator code/);

  // Concurrent requests with the SAME valid code: exactly ONE wins (atomic replay protection)
  const step = Math.floor(s.nowRef.value / 1000 / 30);
  const validCode = await computeTotpCode(base32Decode(TEST_BASE32_SECRET), step);
  const [r1, r2] = await Promise.all([
    s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: validCode } }),
    s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: validCode } }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 403]);

  const dash = await s.req('/admin/', { token: 'tok-op1', accept: 'text/html' });
  assert.equal(dash.status, 200);
  assert.match(await dash.text(), /Lock admin session/);

  const custPage = await s.req('/admin/customers/?q=%25', { token: 'tok-op1', accept: 'text/html' });
  assert.equal(custPage.status, 200);
  const custHtml = await custPage.text();
  assert.match(custHtml, /wild_test%1@example\.test/);
  assert.doesNotMatch(custHtml, /customer@example\.test/);

  const auditPage = await s.req('/admin/audit/', { token: 'tok-op1', accept: 'text/html' });
  assert.equal(auditPage.status, 200);
  assert.match(await auditPage.text(), /mfa_totp_verified/);

  assert.equal((await s.req('/api/team/studios', { method: 'POST', token: 'tok-op1', body: {} })).status, 403);
  assert.equal((await s.req('/api/super-admin/operators/revoke', { method: 'POST', token: 'tok-op1', body: { target: 'op-2' } })).status, 403);

  // Locking session drops grants atomically
  assert.equal((await s.req('/admin/mfa/lock', { method: 'POST', token: 'tok-op1', accept: 'text/html' })).status, 303);
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);

  // Audit outage during MFA verify fails closed with 503 and grants nothing
  s.nowRef.value += 31_000;
  await s.opDb.prepare("CREATE TRIGGER fixture_mfa_audit_outage BEFORE INSERT ON operator_audit_log WHEN NEW.reason='mfa_totp_verified' BEGIN SELECT RAISE(ABORT, 'synthetic-mfa-audit-outage'); END;").run();
  const outageCode = await computeTotpCode(base32Decode(TEST_BASE32_SECRET), Math.floor(s.nowRef.value / 1000 / 30));
  assert.equal((await s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: outageCode } })).status, 503);
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 403);
  await s.opDb.prepare('DROP TRIGGER fixture_mfa_audit_outage').run();

  // 5 wrong codes trigger 15-minute lockout even when the next valid code is supplied
  s.nowRef.value += 31_000;
  for (let i = 0; i < 4; i++) {
    assert.equal((await s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: '999999' } })).status, 403);
  }
  assert.equal((await s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: '999999' } })).status, 429);
  const nextValid = await computeTotpCode(base32Decode(TEST_BASE32_SECRET), Math.floor(s.nowRef.value / 1000 / 30));
  assert.equal((await s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: nextValid } })).status, 429);

  s.nowRef.value += 16 * 60 * 1000;
  const afterLockoutCode = await computeTotpCode(base32Decode(TEST_BASE32_SECRET), Math.floor(s.nowRef.value / 1000 / 30));
  const formResp = await s.req('/admin/mfa/verify', {
    method: 'POST',
    token: 'tok-op1',
    accept: 'text/html',
    contentType: 'application/x-www-form-urlencoded',
    rawBody: `code=${afterLockoutCode}`,
  });
  assert.equal(formResp.status, 303);
  assert.equal(formResp.headers.get('location'), ORIGIN + '/admin/');
});

test('Missing OPERATOR_TOTP_KEY fails closed with 503', async (t) => {
  const s = await setup(t, { opEnvOverrides: { OPERATOR_TOTP_KEY: undefined } });
  await s.enrollOperator('op-1', { scopes: ['dashboard.read'], totpSecret: TEST_BASE32_SECRET });
  assert.equal((await s.req('/admin/mfa/verify', { method: 'POST', token: 'tok-op1', body: { code: '123456' } })).status, 503);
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

  const wild = await s.req('/api/super-admin/customers?q=%25', { token: 'tok-op1' });
  assert.equal(wild.status, 200);
  const wildData = await wild.json();
  assert.equal(wildData.customers.length, 1);
  assert.equal(wildData.customers[0].id, 'wild_1');

  assert.equal((await s.req('/api/team/studios', { method: 'POST', token: 'tok-op1', origin: 'https://evil.example', body: {} })).status, 403);

  const delegated = await s.req('/api/team/studios', { method: 'POST', token: 'tok-op1', body: { name: 'Test' } });
  assert.equal(delegated.status, 200);
  assert.equal(s.studioCalls.length, 1);
  assert.equal(s.studioCalls[0].hasAccessJwt, false);

  const auditResp = await s.req('/api/super-admin/audit', { token: 'tok-op1' });
  assert.equal(auditResp.status, 200);
  assert.ok((await auditResp.json()).events.length >= 2);

  await assert.rejects(() => s.opDb.prepare("UPDATE operator_audit_log SET reason='tampered' WHERE id=1").run());
  await assert.rejects(() => s.opDb.prepare('DELETE FROM operator_audit_log WHERE id=1').run());

  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op2' })).status, 200);
  const revoke = await s.req('/api/super-admin/operators/revoke', {
    method: 'POST',
    token: 'tok-op1',
    body: { target: 'op-2', revokeSubject: true, reason: 'rotation' },
  });
  assert.equal(revoke.status, 200);
  assert.equal((await revoke.json()).subjectDeactivated, true);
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
  await s.opDb.prepare('UPDATE operator_grants SET issued_at=? WHERE subject=?').bind(s.nowRef.value + 5000, 'op-1').run();
  assert.equal((await s.req(path, { token: 'tok-op1' })).status, 403);
  s.nowRef.value += 5001;
  assert.equal((await s.req(path, { token: 'tok-op1' })).status, 200);
});

test('allowed reads stop on unavailable audit storage; revocation and its audit commit together', async (t) => {
  const s = await setup(t);
  await s.enrollOperator('op-1');
  await s.enrollOperator('op-2');
  await s.grant('op-1', 'dashboard.read', 'tok-op1');
  await s.grant('op-1', 'operator.revoke', 'tok-op1');
  await s.grant('op-2', 'dashboard.read', 'tok-op2');
  await s.opDb.prepare("CREATE TRIGGER fixture_audit_outage BEFORE INSERT ON operator_audit_log WHEN NEW.event_type='authorize_allow' BEGIN SELECT RAISE(ABORT, 'synthetic-write-outage'); END;").run();
  assert.equal((await s.req('/api/super-admin/summary', { token: 'tok-op1' })).status, 503);
  await s.opDb.prepare('DROP TRIGGER fixture_audit_outage').run();
  await s.opDb.prepare("CREATE TRIGGER fixture_revocation_outage BEFORE INSERT ON operator_audit_log WHEN NEW.event_type='subject_revoked' BEGIN SELECT RAISE(ABORT, 'synthetic-write-outage'); END;").run();
  const revoke = () => s.req('/api/super-admin/operators/revoke', { method: 'POST', token: 'tok-op1', body: { target: 'op-2', revokeSubject: true, reason: 'rotation' } });
  assert.equal((await revoke()).status, 503);
  assert.equal((await s.opDb.prepare("SELECT active FROM operator_subjects WHERE subject='op-2'").first()).active, 1);
  assert.equal((await s.opDb.prepare("SELECT revoked FROM operator_grants WHERE subject='op-2'").first()).revoked, 0);
  await s.opDb.prepare('DROP TRIGGER fixture_revocation_outage').run();
  assert.equal((await revoke()).status, 200);
  assert.equal((await s.opDb.prepare("SELECT COUNT(*) AS n FROM operator_audit_log WHERE event_type='subject_revoked' AND target_subject='op-2'").first()).n, 1);
});
