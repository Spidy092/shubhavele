import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createOperatorPricingHandler } from '../workers/application/operator-pricing.mjs';
import { executeNativePricing } from '../workers/application/pricing/index.mjs';

const ORIGIN = 'https://shubhavele.life', OWNER = 'fixture-owner', PATH = '/admin/pricing/';
async function ddl(db, file) {
  let buf = '', trigger = false;
  for (const line of (await fs.readFile(file, 'utf8')).split(/\r?\n/)) {
    if (/^\s*--/.test(line) || !line.trim()) continue;
    buf += line + '\n';
    if (/CREATE TRIGGER/i.test(line)) trigger = true;
    if ((trigger && /\bEND;\s*$/i.test(line)) || (!trigger && /;\s*$/.test(line))) {
      await db.prepare(buf.trim()).run(); buf = ''; trigger = false;
    }
  }
  assert.equal(buf.trim(), '');
}

test('native private pricing read-only and edit affordances follow the existing exact D1 pricing scopes', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers:[{ name:'pricing-read-scope', modules:true, compatibilityDate:'2026-12-10',
      script:'export default {fetch(){return new Response()}}', d1Databases:['DB'] }],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database('DB', 'pricing-read-scope');
  for (const path of ['migrations/0001_auth.sql', 'optional-migrations/operator-native-totp/0001.sql',
    'optional-migrations/native-pricing/0001.sql']) await ddl(DB, 'workers/application/' + path);
  const start = Date.now() - 20_000;
  await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(OWNER,start,start).run();
  await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES('fixture-session',?,'fixture-cookie',?,?,?)")
    .bind(new Date(start+300_000).toISOString(),start,start,OWNER).run();
  await DB.prepare('INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)').bind(OWNER).run();
  await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(OWNER).run();
  const grant = (action, at) => DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)")
    .bind(OWNER,action,at).run();
  await grant('pricing.read',start);
  let proof = { subject:OWNER, sessionId:'fixture-session', issuedAt:start+1000, expiresAt:start+250_000 };
  const storeProof = () => DB.prepare("INSERT OR REPLACE INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) SELECT 'fixture-session',user_id,epoch,?,?,? FROM operator_native_subject WHERE user_id=?")
    .bind('f'.repeat(64),proof.issuedAt,proof.expiresAt,OWNER).run();
  await storeProof();
  let afterBatch = null;
  const env = { APP_ORIGIN:ORIGIN, APP_ENV:'production', SUPER_ADMIN_ENABLED:'true',
    OPERATOR_PRICING_UI_ENABLED:'true', OPERATOR_MFA_MODE:'native-owner', OPERATOR_TOTP_ENABLED:'true',
    OPERATOR_TOTP_OWNER_ID:OWNER, DB:{
      prepare:DB.prepare.bind(DB),
      async batch(statements) {
        const result = await DB.batch(statements);
        if (afterBatch) { const step = afterBatch; afterBatch = null; await step(); }
        return result;
      },
    },
  };
  // Production handler with injected synthetic, server-resolved proof and identity.
  // Native D1 checks still use the real schema and current scope/proof rows.
  const handler = createOperatorPricingHandler(async () => proof);
  const identity = async () => ({ id:OWNER, emailVerified:true });
  const call = (url = PATH, opts = {}) => handler(new Request(ORIGIN+url, {
    ...opts, headers:{ 'sec-fetch-site':'same-origin', ...opts.headers },
  }),env,identity);
  const read = body => executeNativePricing(env,proof,body);
  const post = (overrides = {}, operation = crypto.randomUUID()) => call(PATH+'revise',{
    method:'POST', headers:{ origin:ORIGIN,'content-type':'application/x-www-form-urlencoded' },
    body:new URLSearchParams({ offerId:'studio-pro', expectedRevision:'1', operation,
      reason:'correction', price:'123.45', storageGB:'1.25', ...overrides }),
  });
  const count = async table => (await DB.prepare('SELECT COUNT(*) AS n FROM '+table).first()).n;
  const editAudits = async () => (await DB.prepare("SELECT COUNT(*) AS n FROM operator_native_pricing_audit WHERE action='pricing.edit'").first()).n;
  const revoke = action => DB.prepare('UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE subject=? AND action=?')
    .bind(Date.now(),OWNER,action).run();
  const html = async url => {
    const res = await call(url);
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control'),/no-store/);
    return res.text();
  };
  const before = await DB.prepare("SELECT revision,amount_paisa,storage_bytes FROM operator_native_price_versions WHERE offer_id='studio-pro' AND revision=1").first();

  await t.test('read-only view exposes private drafts and history, not edit affordances', async () => {
    const detail = await html(PATH+'?offer=studio-pro');
    assert.equal(/<form[^>]*data-pricing-edit/.test(detail),false,'read-only pricing must not render an enabled edit form');
    assert.match(detail,/Read-only pricing access/);
    assert.match(detail,/Version history/);
    const catalogue = await html(PATH);
    assert.match(catalogue,/View draft and history/);
    assert.doesNotMatch(catalogue,/Edit draft or see history/);
    const native = await read({ action:'catalogue' });
    assert.equal(native.status,200);
    const data = await native.json();
    assert.equal(data.canEditDrafts,false);
    assert.equal(data.checkoutEnabled,false);
    assert.equal(data.offers.length,12);
    assert.ok(data.offers.some(x=>x.family==='invitation'));
    assert.ok(data.offers.some(x=>x.family==='studio'&&x.billingBasis==='monthly'));
    assert.ok(data.offers.every(x=>x.currency==='INR'&&x.publicDisplay===false&&x.liveCheckout===false&&x.state==='private-draft'));
    assert.ok(data.offers.every(x=>x.taxTreatment===null&&x.hostingDays===null&&x.seatCount===null));
    assert.equal((await read({action:'activate'})).status,400);
    assert.equal(await editAudits(),0);
  });

  await t.test('direct edit with read-only scope denied without writing a version', async () => {
    assert.equal((await post()).status,403);
    assert.equal(await count('operator_native_price_versions'),12);
    assert.equal(await editAudits(),0);
  });

  await t.test('a newly granted edit scope is not advertised until proof is fresh', async () => {
    await grant('pricing.edit',Date.now());
    const stale = await (await read({ action:'catalogue' })).json();
    const staleHtml = await html(PATH+'?offer=studio-pro');
    const denied = await post();
    await new Promise(resolve=>setTimeout(resolve,10));
    proof = { ...proof, issuedAt:Date.now(), expiresAt:Date.now()+230_000 };
    await storeProof();
    const current = await (await read({ action:'catalogue' })).json();
    assert.equal(stale.canEditDrafts,false);
    assert.doesNotMatch(staleHtml,/<form[^>]*data-pricing-edit/);
    assert.equal(denied.status,403);
    assert.equal(current.canEditDrafts,true);
    assert.match(await html(PATH),/Edit draft or see history/);
    assert.match(await html(PATH+'?offer=studio-pro'),/<form[^>]*data-pricing-edit/);
    assert.equal(await editAudits(),0);
    assert.equal(await count('operator_native_price_versions'),12);
  });

  await t.test('authorized draft edit keeps original version and checkout flags unchanged', async () => {
    const operation = crypto.randomUUID();
    const saved = await post({},operation);
    assert.equal(saved.status,200);
    assert.match(await saved.text(),/Draft saved/);
    const history = await (await read({action:'history',offerId:'studio-pro',beforeRevision:null})).json();
    assert.equal(history.canEditDrafts,true);
    assert.equal(history.checkoutEnabled,false);
    assert.deepEqual(history.offers.map(x=>x.revision),[2,1]);
    assert.equal(history.offers[0].amountPaisa,12345);
    assert.equal(history.offers[0].storageBytes,1250000000);
    assert.ok(history.offers.every(x=>x.currency==='INR'&&x.liveCheckout===false&&x.publicDisplay===false));
    assert.deepEqual(await DB.prepare("SELECT revision,amount_paisa,storage_bytes FROM operator_native_price_versions WHERE offer_id='studio-pro' AND revision=1").first(),before);
    assert.equal(await count('operator_native_price_versions'),13);
    const replay = await post({},operation);
    assert.match(await replay.text(),/already been saved/);
    assert.equal(await count('operator_native_price_versions'),13);
    const stale = await post();
    assert.equal(stale.status,409);
    const malformed = await post({expectedRevision:'2',price:'1e2'});
    assert.equal(malformed.status,400);
    assert.equal(await count('operator_native_price_versions'),13);
  });

  await t.test('edit revocation between catalogue and history read removes editor; stale POST denied', async () => {
    const audit = await editAudits();
    afterBatch = () => revoke('pricing.edit');
    const detail = await html(PATH+'?offer=studio-pro');
    assert.match(detail,/Read-only pricing access/);
    assert.doesNotMatch(detail,/<form[^>]*data-pricing-edit/);
    assert.match(detail,/Version history/);
    assert.match(await html(PATH+'?offer=studio-pro&before=2'),/Read-only pricing access/);
    const catalogue = await (await read({action:'catalogue'})).json();
    assert.equal(catalogue.canEditDrafts,false);
    assert.equal((await post({expectedRevision:'2'})).status,403);
    assert.equal(await count('operator_native_price_versions'),13);
    assert.equal(await editAudits(),audit);
    await revoke('pricing.read');
    assert.equal((await call(PATH+'?offer=studio-pro')).status,403);
    assert.equal((await read({action:'catalogue'})).status,403);
  });
});
