import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pdfFromJpegs} from '../../album/pdf.mjs';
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
          r2Buckets: ['PROOFS','ALBUM_FILES'],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());

  const DB = await mf.getD1Database('DB', 'studio-prod-smoke');
  const PROOFS = await mf.getR2Bucket('PROOFS', 'studio-prod-smoke');
  const ALBUM_FILES=await mf.getR2Bucket('ALBUM_FILES','studio-prod-smoke');

  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  assert.deepEqual(files, [
    '0001_photo_studio.sql',
    '0002_private_review.sql',
    '0003_owner_activation.sql',
    '0011_proof_allowance.sql',
    '0012_production_proof_guard.sql',
  ]);
  for (const file of [...files.map(f=>path.join(MIGRATIONS_DIR,f)),path.resolve(import.meta.dirname,'../proposed/0009_album_delivery.sql'),path.resolve(import.meta.dirname,'../optional/hosted-album/0013_shared_album_storage.sql')]) {
    const sql = (await fs.readFile(file, 'utf8')).replace(/^\s*--.*$/gm, '');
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
    STUDIO_PROOF_ALLOWANCE: 'enabled', STUDIO_SHARED_ALBUM_QUOTA:'enabled', STUDIO_ALBUM_EDITOR:'enabled', STUDIO_ALBUM_PILOT:'enabled', ALBUM_FILES,
    ALBUM_UI:{async fetch(req){return new Response(await fs.readFile(path.resolve(import.meta.dirname,'../../album/desk-entry.html'),'utf8'),{headers:{'content-type':'text/html'}})}},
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

  return { DB, PROOFS, ALBUM_FILES, env, call };
}

test('production normal Studio album: paid fixture metered proof, exact revision approval, private delivery and shared storage', async (t) => {
  const { DB, call, env, ALBUM_FILES } = await setup(t);

  // 1. Host fence
  assert.equal((await call('/desk/health', { origin: 'https://evil.example' })).status, 404);

  // 2. Health check against exact production schema + IDENTITY + PROOFS
  const health = await call('/desk/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ready' });
  assert.equal(health.headers.get('x-robots-tag'), 'noindex, nofollow');

  // 3. All required HTML pages return 200 with noindex
  for (const page of ['/desk/', '/desk/sign-in/', '/activate/', '/review/']) {
    const r = await call(page);
    assert.equal(r.status, 200, `expected 200 for ${page}`);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow', `noindex missing on ${page}`);
  }

  // 4. Customer sees zero studios and cannot touch team routes
  const custSess = await call('/api/session', { token: 'tok-customer' });
  assert.equal(custSess.status, 200);
  assert.deepEqual((await custSess.json()).studios, []);
  assert.equal((await call('/api/team/studios', { method: 'POST', token: 'tok-customer', body: { name: 'X', purchaseReference: 'PUR-1', ownerSubject: 'cust-1' } })).status, 403);

  // 5. Real team operator provisions studio, issues owner activation, wrong account denied, owner activates
  const provision = await call('/api/team/studios', {
    method: 'POST',
    token: 'tok-team',
    body: { name: 'Kaveri Studio', purchaseReference: 'PUR-1', ownerSubject: 'owner-1' },
  });
  assert.equal(provision.status, 201);
  const { id: studioId } = await provision.json();

  const issueAct = await call(`/api/team/studios/${studioId}/activation`, {
    method: 'POST',
    token: 'tok-team',
    body: { expectedGeneration: 0 },
  });
  assert.equal(issueAct.status, 201);
  const { activationPath } = await issueAct.json();
  assert.match(activationPath, /^\/activate\/#activation=sa1_[a-f0-9]{64}$/);
  const actToken = activationPath.split('=')[1];

  assert.equal((await call('/api/studio-activation/consume', { method: 'POST', token: 'tok-customer', body: { token: actToken } })).status, 409);
  assert.equal((await call('/api/studio-activation/consume', { method: 'POST', token: 'tok-owner', body: { token: actToken } })).status, 200);
  // Replay denied
  assert.equal((await call('/api/studio-activation/consume', { method: 'POST', token: 'tok-owner', body: { token: actToken } })).status, 409);

  const ownerSess = await (await call('/api/session', { token: 'tok-owner' })).json();
  assert.equal(ownerSess.studios.length, 1);
  assert.equal(ownerSess.studios[0].id, studioId);

  // 6. Owner creates client -> project -> gallery
  const clientRes = await call(`/api/studios/${studioId}/clients`, { method: 'POST', token: 'tok-owner', body: { name: 'Asha & Dev' } });
  assert.equal(clientRes.status, 201);
  const { id: clientId } = await clientRes.json();

  const projRes = await call(`/api/studios/${studioId}/projects`, { method: 'POST', token: 'tok-owner', body: { clientId, name: 'Wedding' } });
  assert.equal(projRes.status, 201);
  const { id: projectId } = await projRes.json();

  const galRes = await call(`/api/studios/${studioId}/galleries`, { method: 'POST', token: 'tok-owner', body: { projectId, name: 'Muhurtham' } });
  assert.equal(galRes.status, 201);
  const { id: galleryId } = await galRes.json();

  const revRes = await call(`/api/studios/${studioId}/galleries/${galleryId}/revisions`, {
    method: 'POST',
    token: 'tok-owner',
    body: { expectedVersion: 0, items: [{ assetId: 'img-001', fileName: 'IMG_001.JPG' }] },
  });
  assert.equal(revRes.status, 201);

  // 7. Proof upload fails closed (507) with NO allowance row in prod
  const png = makePng();
  const deniedUpload = await call(`/api/studios/${studioId}/galleries/${galleryId}/proofs/img-001`, {
    method: 'PUT',
    token: 'tok-owner',
    headers: { 'Content-Type': 'image/png' },
    rawBody: png,
  });
  assert.equal(deniedUpload.status, 507);

  // Add active allowance and retry upload -> 201
  await DB.prepare("INSERT INTO photo_proof_allowances (studio_id, offer_version, max_bytes, expires_at) VALUES (?, 'v1', 100000, unixepoch() + 3600)").bind(studioId).run();
  const okUpload = await call(`/api/studios/${studioId}/galleries/${galleryId}/proofs/img-001`, {
    method: 'PUT',
    token: 'tok-owner',
    headers: { 'Content-Type': 'image/png' },
    rawBody: png,
  });
  assert.equal(okUpload.status, 201);

  // 8. Owner creates couple review pass -> returns /review/#review=ps1_...
  const passRes = await call(`/api/studios/${studioId}/galleries/${galleryId}/grants`, {
    method: 'POST',
    token: 'tok-owner',
    body: { role: 'couple', version: 1, expiresInHours: 24 },
  });
  assert.equal(passRes.status, 201);
  const pass = await passRes.json();
  assert.match(pass.reviewPath, /^\/review\/#review=ps1_[a-f0-9]{64}$/);

  // 9. Couple loads /api/review, downloads private proof, picks photo, approves final
  const revAuth = { Authorization: 'Bearer ' + pass.token };
  const reviewGet = await call('/api/review', { headers: revAuth });
  assert.equal(reviewGet.status, 200);
  const reviewData = await reviewGet.json();
  assert.equal(reviewData.items.length, 1);
  assert.equal(reviewData.items[0].hasProof, true);

  const proofGet = await call('/api/review/proofs/img-001', { headers: revAuth });
  assert.equal(proofGet.status, 200);
  assert.equal((await proofGet.arrayBuffer()).byteLength, png.byteLength);

  const pickRes = await call('/api/review/picks', {
    method: 'PUT',
    headers: revAuth,
    body: { expectedEdition: 0, selectedAssetIds: ['img-001'] },
  });
  assert.equal(pickRes.status, 200);

  const approveRes = await call('/api/review/approve', {
    method: 'POST',
    headers: revAuth,
    body: { expectedEdition: 1 },
  });
  assert.equal(approveRes.status, 201);

  // 10. Owner checks authoritative couple approval and allowance usage
  const approvalRes = await call(`/api/studios/${studioId}/galleries/${galleryId}/couple-approval/1`, { token: 'tok-owner' });
  assert.equal(approvalRes.status, 200);
  const { approval } = await approvalRes.json();
  assert.deepEqual(approval.assetIds, ['img-001']);

  const usageRes = await call(`/api/studios/${studioId}/galleries?usage=1`, { token: 'tok-owner' });
  assert.equal(usageRes.status, 200);
  const { allowance } = await usageRes.json();
  assert.equal(allowance.storedBytes, png.byteLength);
  assert.equal(allowance.reservedBytes, 0);
  const missing=await call('/desk/album-capabilities',{token:'tok-owner'});
  assert.deepEqual(await missing.json(),{albumEditor:true,albumReview:true});
  assert.equal((await call('/desk/album-capabilities',{token:'tok-customer'})).status,403);
  const page=await call('/desk/album/',{token:'tok-owner'});assert.equal(page.status,200);assert.match(await page.text(),/Album design/);
  assert.equal((await call('/desk/album/',{token:'tok-customer'})).status,404);
  env.STUDIO_ALBUM_PILOT='disabled';
  assert.equal((await call('/desk/album/',{token:'tok-owner'})).status,200);
  assert.deepEqual(await (await call('/desk/album-capabilities',{token:'tok-owner'})).json(),{albumEditor:true,albumReview:false});
  env.STUDIO_ALBUM_EDITOR='disabled';assert.equal((await call('/desk/album/',{token:'tok-owner'})).status,404);env.STUDIO_ALBUM_EDITOR='enabled';
  env.STUDIO_ALBUM_PILOT='enabled';

  const pdf=Buffer.from(await pdfFromJpegs([{width:1,height:1,jpeg:Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDpqKKK+ZPYP//Z','base64')}]).arrayBuffer());
  const dig=createHash('sha256').update(pdf).digest('hex');
  const offer=(edition=0,token='tok-owner',recipient='cust-1',extra={})=>call('/api/albums/'+galleryId,{method:'PUT',token,rawBody:pdf,
   headers:{'content-type':'application/pdf','content-length':String(pdf.length),'x-studio-context':token==='tok-owner'?'owner-1':'cust-1',
    'x-recipient':recipient,'x-version':'1','x-edition':String(edition),'x-minutes':'60','x-digest':dig,...extra}});
  // Existing proof bytes count toward the same allowance; insufficient cap must never write album objects.
  await DB.prepare('UPDATE photo_proof_allowances SET max_bytes=? WHERE studio_id=?').bind(png.byteLength+pdf.length-1,studioId).run();
  assert.equal((await offer()).status,507);
  assert.equal((await ALBUM_FILES.list()).objects.length,0);
  assert.equal((await offer(0,'tok-customer','owner-1')).status,404);
  await DB.prepare('UPDATE photo_proof_allowances SET max_bytes=? WHERE studio_id=?').bind(png.byteLength+pdf.length,studioId).run();
  const offered=await offer();assert.equal(offered.status,201,await offered.clone().text());const album=await offered.json();
  assert.equal(album.digest,dig);
  const usage=await (await call('/api/studios/'+studioId+'/galleries?usage=1',{token:'tok-owner'})).json();assert.equal(usage.allowance.storedBytes,png.byteLength+pdf.length);
  assert.equal(usage.allowance.reservedBytes,0);
  assert.equal((await ALBUM_FILES.list()).objects.length,1);
  const read=()=>call('/api/albums/'+album.id+'/proof',{token:'tok-customer',headers:{'x-studio-context':'cust-1'}});
  assert.deepEqual(Buffer.from(await (await read()).arrayBuffer()),pdf);
  assert.equal((await call('/api/albums/'+album.id+'/proof',{token:'tok-owner',headers:{'x-studio-context':'owner-1'}})).status,404);
  assert.equal((await call('/api/albums/'+album.id+'/decide',{method:'POST',token:'tok-customer',headers:{'x-studio-context':'cust-1'},body:{digest:'0'.repeat(64),decision:'approved',feedback:''}})).status,404);
  const approved=await call('/api/albums/'+album.id+'/decide',{method:'POST',token:'tok-customer',headers:{'x-studio-context':'cust-1'},body:{digest:dig,decision:'approved',feedback:''}});assert.equal(approved.status,200);
  const delivered=await call('/api/albums/'+album.id+'/deliver',{method:'POST',token:'tok-owner',headers:{'x-studio-context':'owner-1'},body:{digest:dig}});assert.equal(delivered.status,200);
  assert.deepEqual(Buffer.from(await (await call('/api/albums/'+album.id+'/delivery',{token:'tok-customer',headers:{'x-studio-context':'cust-1'}})).arrayBuffer()),pdf);

  // A gallery proof cannot spend bytes already occupied by the album, including while album feature is disabled.
  const g2=await (await call('/api/studios/'+studioId+'/galleries',{method:'POST',token:'tok-owner',body:{projectId,name:'Reception'}})).json();
  assert.equal((await call('/api/studios/'+studioId+'/galleries/'+g2.id+'/revisions',{method:'POST',token:'tok-owner',body:{expectedVersion:0,items:[{assetId:'img-002',fileName:'img-002.png'}]}})).status,201);
  const upload=()=>call('/api/studios/'+studioId+'/galleries/'+g2.id+'/proofs/img-002',{method:'PUT',token:'tok-owner',headers:{'content-type':'image/png'},rawBody:png});
  env.STUDIO_ALBUM_PILOT='disabled';assert.equal((await upload()).status,507);env.STUDIO_ALBUM_PILOT='enabled';
  // Concurrent album + new photo cannot both consume the remaining shared storage.
  await DB.prepare('UPDATE photo_proof_allowances SET max_bytes=? WHERE studio_id=?').bind(png.byteLength+pdf.length+Math.max(png.byteLength,pdf.length),studioId).run();
  const competing=await Promise.all([offer(1),upload()]);assert.deepEqual(competing.map(x=>x.status).sort(),[201,507]);
  const stored=await DB.prepare('SELECT bytes_used,max_bytes FROM photo_studio_shared_storage WHERE studio_id=?').bind(studioId).first();assert.ok(stored.bytes_used<=stored.max_bytes);
  const revoked=await call('/api/albums/'+album.id+'/proof',{token:'tok-customer',headers:{'x-studio-context':'cust-1'}});
  if(competing[0].status===201)assert.equal(revoked.status,404);
  await DB.prepare('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?').bind(studioId,'owner-1').run();
  assert.equal((await read()).status,404);

});
