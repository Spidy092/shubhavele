import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import studioEntry from '../production-entry.mjs';

const ORIGIN = 'https://shubhavele.life';
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../../ops/cloudflare/studio-production/migrations');

function makePng() {
  const chunk = (name, bytes) => {
    const block = Buffer.concat([Buffer.from(name), bytes]);
    const len = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    len.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(block));
    return Buffer.concat([len, block, crc]);
  };
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
    chunk('IDAT', deflateSync(Buffer.from([0, 1, 2, 3]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function setup(t) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'studio-prod-smoke',
          modules: true,
          compatibilityDate: '2026-12-10',
          script: 'export default { fetch() { return new Response(); } }',
          d1Databases: ['DB'],
          r2Buckets: ['PROOFS'],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());

  const DB = await mf.getD1Database('DB', 'studio-prod-smoke');
  const PROOFS = await mf.getR2Bucket('PROOFS', 'studio-prod-smoke');

  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  assert.deepEqual(files, [
    '0001_photo_studio.sql',
    '0002_private_review.sql',
    '0003_owner_activation.sql',
    '0011_proof_allowance.sql',
    '0012_production_proof_guard.sql',
  ]);
  for (const file of files) {
    const sql = (await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8')).replace(/^\s*--.*$/gm, '');
    const stmts = [];
    let buf = '';
    let inTrigger = false;
    for (const line of sql.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      buf += line + '\n';
      if (/\bBEGIN\b/i.test(trimmed)) inTrigger = true;
      if (inTrigger && /\bEND\s*;$/i.test(trimmed)) {
        stmts.push(buf.trim());
        buf = '';
        inTrigger = false;
      } else if (!inTrigger && trimmed.endsWith(';')) {
        stmts.push(buf.trim());
        buf = '';
      }
    }
    if (buf.trim()) stmts.push(buf.trim());
    for (const stmt of stmts) await DB.prepare(stmt).run();
  }

  const users = new Map([
    ['tok-customer', { subject: 'cust-1', email: 'cust@example.test', teamAdmin: false }],
    ['tok-owner', { subject: 'owner-1', email: 'owner@example.test', teamAdmin: false }],
    ['tok-team', { subject: 'team-1', email: 'team@example.test', teamAdmin: true }],
  ]);

  const IDENTITY = {
    async fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === '/api/auth/capabilities') {
        return Response.json({ google: false, password: true });
      }
      if (u.pathname === '/api/auth/get-session') {
        const cookie = req.headers.get('cookie') || '';
        const m = cookie.match(/__Secure-better-auth\.session_token=([^;]+)/);
        const user = m ? users.get(m[1]) : null;
        if (!user) return Response.json(null);
        return Response.json({
          user: { id: user.subject, email: user.email, emailVerified: true },
          session: { id: 'sess-' + user.subject, userId: user.subject, expiresAt: new Date(Date.now() + 3600_000).toISOString() },
        });
      }
      return new Response('', { status: 404 });
    },
  };

  // Seed one active team operator + one verified purchase (no default studios).
  await DB.prepare("INSERT INTO photo_team_operators (subject, active) VALUES ('team-1', 1)").run();
  await DB.prepare("INSERT INTO photo_verified_purchases (purchase_reference, owner_subject, active) VALUES ('PUR-1', 'owner-1', 1)").run();

  const env = {
    DB,
    PROOFS,
    IDENTITY,
    STUDIO_ENV: 'production',
    AUTH_ORIGIN: ORIGIN,
    STUDIO_AUTH_UI: 'enabled',
    STUDIO_PROOF_ALLOWANCE: 'enabled',
  };

  const call = (p, { method = 'GET', token, body, rawBody, headers = {}, origin = ORIGIN } = {}) => {
    const h = new Headers(headers);
    if (token) h.set('Cookie', `__Secure-better-auth.session_token=${token}`);
    if (method !== 'GET' && method !== 'HEAD') {
      h.set('Origin', origin);
      if (body !== undefined) h.set('Content-Type', 'application/json');
    }
    return studioEntry.fetch(
      new Request(origin + p, {
        method,
        headers: h,
        body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
      }),
      env,
    );
  };

  return { DB, PROOFS, env, call };
}

async function galleryFixture(t) {
  const f = await setup(t);
  const post = async (url, token, body, status = 201) => {
    const r = await f.call(url, { method: 'POST', token, body });
    assert.equal(r.status, status, await r.clone().text());
    return r.json();
  };
  const { id: studioId } = await post('/api/team/studios', 'tok-team',
    { name: 'Fixture studio', purchaseReference: 'PUR-1', ownerSubject: 'owner-1' });
  const { activationPath } = await post('/api/team/studios/' + studioId + '/activation',
    'tok-team', { expectedGeneration: 0 });
  await post('/api/studio-activation/consume', 'tok-owner', { token: activationPath.split('=')[1] }, 200);
  const base = '/api/studios/' + studioId;
  const { id: clientId } = await post(base + '/clients', 'tok-owner', { name: 'Fixture client' });
  const { id: projectId } = await post(base + '/projects', 'tok-owner', { clientId, name: 'Fixture project' });
  const { id: galleryId } = await post(base + '/galleries', 'tok-owner', { projectId, name: 'Fixture gallery' });
  await post(base + '/galleries/' + galleryId + '/revisions', 'tok-owner',
    { expectedVersion: 0, items: [{ assetId: 'img-001', fileName: 'fixture.png' }] });
  const png = makePng();
  await f.DB.prepare("INSERT INTO photo_proof_allowances (studio_id, offer_version, max_bytes, expires_at) VALUES (?, 'v1', ?, unixepoch() + 3600)")
    .bind(studioId, png.byteLength).run();
  const upload = () => f.call(base + '/galleries/' + galleryId + '/proofs/img-001', {
    method: 'PUT', token: 'tok-owner', rawBody: png, headers: { 'Content-Type': 'image/png' },
  });
  const reservation = () => f.DB.prepare('SELECT storage_key, byte_size FROM photo_proof_reservations WHERE studio_id=?').bind(studioId).first();
  const proof = () => f.DB.prepare('SELECT storage_key, byte_size FROM photo_proofs WHERE studio_id=?').bind(studioId).first();
  return { ...f, studioId, png, upload, reservation, proof };
}

// Inject only transport outcomes; stored objects and reservation/accounting writes use
// native disposable R2/D1. Nothing here contacts or modifies a real tenant/provider.
function overrideProofTransport(f, mode) {
  const native = f.PROOFS;
  let checks = 0;
  f.env.PROOFS = {
    put: (...args) => native.put(...args),
    get: (...args) => native.get(...args),
    async head(key) {
      checks++;
      if (checks === 1) {
        if (mode === 'revocation') {
          const stored = await native.head(key);
          await f.DB.prepare('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?')
            .bind(f.studioId, 'owner-1').run();
          return stored;
        }
        // Simulate the write having reached storage, but readback was not confirmed.
        return null;
      }
      if (mode === 'unknown') throw new Error('Injected readback transport failure');
      return native.head(key);
    },
    async delete(key) {
      // Acknowledged delete without confirmed absence; use the real R2 readback
      // to distinguish this outcome from a successful deletion.
      if (mode === 'retained' || mode === 'revocation') return;
      return native.delete(key);
    },
  };
}

test('failed proof write readback retains capacity when deletion does not remove the object', async (t) => {
  const f = await galleryFixture(t);
  overrideProofTransport(f, 'retained');
  assert.equal((await f.upload()).status, 503);
  const pending = await f.reservation();
  assert.ok(pending, 'unverified deletion must retain the existing reservation');
  assert.equal(pending.byte_size, f.png.byteLength);
  assert.equal((await f.PROOFS.head(pending.storage_key)).size, f.png.byteLength);
  assert.equal(await f.proof(), null);
  f.env.PROOFS = f.PROOFS;
  assert.equal((await f.upload()).status, 409, 'refresh/retry cannot free or duplicate reserved bytes');
  assert.equal((await f.PROOFS.list()).objects.length, 1);
});

test('failed proof write permits retry after confirmed object absence', async (t) => {
  const f = await galleryFixture(t);
  overrideProofTransport(f, 'removed');
  assert.equal((await f.upload()).status, 503);
  assert.equal(await f.reservation(), null);
  assert.equal(await f.proof(), null);
  assert.equal((await f.PROOFS.list()).objects.length, 0);
  f.env.PROOFS = f.PROOFS;
  assert.equal((await f.upload()).status, 201);
  assert.equal(await f.reservation(), null);
  const committed = await f.proof();
  assert.ok(committed);
  assert.equal((await f.PROOFS.head(committed.storage_key)).size, f.png.byteLength);
});

test('failed deletion readback retains reservation when object absence cannot be confirmed', async (t) => {
  const f = await galleryFixture(t);
  overrideProofTransport(f, 'unknown');
  assert.equal((await f.upload()).status, 503);
  const pending = await f.reservation();
  assert.ok(pending, 'unknown absence must not free the reserved bytes');
  assert.equal(await f.PROOFS.head(pending.storage_key), null);
  assert.equal(await f.proof(), null);
  f.env.PROOFS = f.PROOFS;
  assert.equal((await f.upload()).status, 409);
});

test('authorization lost after R2 write denies proof settlement and holds unverified deletion', async (t) => {
  const f = await galleryFixture(t);
  overrideProofTransport(f, 'revocation');
  assert.equal((await f.upload()).status, 409);
  const pending = await f.reservation();
  assert.ok(pending, 'revoked write with uncertain cleanup must retain its reservation');
  assert.equal((await f.PROOFS.head(pending.storage_key)).size, f.png.byteLength);
  assert.equal(await f.proof(), null);
  f.env.PROOFS = f.PROOFS;
  assert.equal((await f.upload()).status, 404);
});

