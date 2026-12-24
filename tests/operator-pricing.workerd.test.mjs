import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import manifest from '../tools/rehearsal/market-offer-drafts-2026-12-24.json' with {type:'json'};
const owner='fixture-owner';
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
   if(/^\s*--/.test(line)||!line.trim())continue;
   buf+=line+'\n';
   if(/CREATE TRIGGER/i.test(line))trigger=true;
   if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false}
 }
 assert.equal(buf.trim(),'');
}
test('same-app-D1 pricing drafts with actual proof and scopes, immutable history and racing writers',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pricing',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','pricing');
 for(const filename of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql'])await ddl(DB,'workers/application/'+filename);
 const now=Date.now()-2000;
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(owner,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES('fixture-session',?,'fixture-cookie',?,?,?)").bind(new Date(now+300000).toISOString(),now,now,owner).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(owner).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(owner).run();
 const proof={subject:owner,sessionId:'fixture-session',issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES('fixture-session',?,1,?,?,?)").bind(owner,'f'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:owner};
 const call=(body={},override={},proofOverride={})=>executeNativePricing({...env,...override},{...proof,...proofOverride},{action:'catalogue',...body});
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const revise=(body={})=>({action:'revise',offerId:'studio-pro',expectedRevision:1,operation:crypto.randomUUID(),reason:'market-review',amountPaisa:89900,storageBytes:100e9,photoCount:null,trialDays:null,...body});
 const count=async(table)=>Number((await DB.prepare('SELECT COUNT(*) AS n FROM '+table).first()).n);
 await t.test('default-off, exact owner/session and separate scope',async()=>{
  assert.equal((await call({}, {OPERATOR_PRICING_UI_ENABLED:'false'})).status,403);
  assert.equal((await call({}, {},{subject:'fixture-customer'})).status,403);
  assert.equal((await call({}, {},{sessionId:'forged-session'})).status,403);
  assert.equal((await call()).status,403);
  assert.equal((await call(revise())).status,403);
  assert.equal((await call({}, {},{issuedAt:Date.now()-10_000,expiresAt:Date.now()-100})).status,403);
  assert.equal((await call({}, {},{expiresAt:Date.now()+400_000})).status,403);
  await grant('pricing.read');
  assert.equal((await call(revise())).status,403);
 });
 await t.test('12 exact approved rows are drafts; history and no exposure of unspecified terms',async()=>{
  const res=await call();assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
  const {offers}=await res.json();assert.equal(offers.length,12);
  for(const o of manifest.offers){
    const row=offers.find(x=>x.id===o.id);assert.equal(row.label,o.reviewLabel);
    for(const k of ['family','billingBasis','amountPaisa','storageBytes','photoCount','trialDays','hostingDays','guestAccessDays','retentionDays','seatCount'])assert.equal(row[k],o[k]);
    assert.equal(row.liveCheckout,false);assert.equal(row.publicDisplay,false);assert.equal(row.taxTreatment,null);assert.equal(row.revision,1);
  }
  assert.equal((await call({action:'activate'})).status,400);
  assert.equal((await call({action:'history',offerId:'studio-pro',beforeRevision:null})).status,200);
  await grant('pricing.edit');
 });
 await t.test('invalid limits, trial payable amount and fabricated terms fail without revisions',async()=>{
  for(const changes of [{storageBytes:null},{photoCount:500},{amountPaisa:-1},{retentionDays:30},{reason:'free form personal input'},{amountPaisa:1.2}])assert.ok([400,409].includes((await call(revise(changes))).status));
  assert.equal((await call(revise({offerId:'studio-trial',amountPaisa:100,storageBytes:1e9,photoCount:100,trialDays:7}))).status,409);
  assert.equal((await call(revise({offerId:'invented-offer'}))).status,409);
  assert.equal(await count('operator_native_price_versions'),12);
 });
 await t.test('edits create a new immutable draft; replay is exact and never overwrites',async()=>{
  const body=revise();let r=await call(body);assert.equal(r.status,201);assert.equal((await r.json()).offer.revision,2);
  r=await call(body);assert.equal(r.status,200);assert.equal((await r.json()).replayed,true);
  assert.equal((await call({...body,amountPaisa:88800})).status,409);
  assert.equal((await call(revise())).status,409);
  const {offers}=await (await call({action:'history',offerId:'studio-pro',beforeRevision:null})).json();
  assert.deepEqual(offers.map(x=>[x.revision,x.amountPaisa]),[[2,89900],[1,99900]]);
  assert.equal(await count('operator_native_price_versions'),13);
  await assert.rejects(DB.prepare("UPDATE operator_native_price_versions SET amount_paisa=1 WHERE offer_id='studio-pro'").run(),/immutable/i);
  await assert.rejects(DB.prepare("DELETE FROM operator_native_price_versions WHERE offer_id='studio-pro'").run(),/immutable/i);
 });
 await t.test('parallel revision race has exactly one winner; original survives',async()=>{
  const result=await Promise.all([call(revise({expectedRevision:2,amountPaisa:80000})),call(revise({expectedRevision:2,amountPaisa:81000}))]);
  assert.deepEqual(result.map(r=>r.status).sort(),[201,409]);assert.equal(await count('operator_native_price_versions'),14);
 });
 await t.test('audit failure rolls back edit and prevents private read',async()=>{
  await DB.prepare("CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON operator_native_pricing_audit WHEN NEW.reason LIKE 'draft_revision:%' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  assert.equal((await call(revise({expectedRevision:3}))).status,503);assert.equal(await count('operator_native_price_versions'),14);
  await DB.prepare('DROP TRIGGER fixture_reject_audit').run();
  await DB.prepare("CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON operator_native_pricing_audit WHEN NEW.reason='native_pricing_catalogue' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  assert.equal((await call()).status,503);
  await DB.prepare('DROP TRIGGER fixture_reject_audit').run();
 });
 await t.test('same statement rechecks session expiry, subject epoch, verified factor and receipt clocks',async()=>{
   const rows=await count('operator_native_price_versions'),audit=await count('operator_native_pricing_audit');
   await DB.prepare("UPDATE session SET expiresAt=? WHERE id='fixture-session'").bind(new Date(Date.now()-100).toISOString()).run();
   assert.equal((await call(revise({expectedRevision:3}))).status,403);assert.equal((await call()).status,403);
   await DB.prepare("UPDATE session SET expiresAt='not-a-timestamp' WHERE id='fixture-session'").run();assert.equal((await call()).status,403);
   await DB.prepare("UPDATE session SET expiresAt=? WHERE id='fixture-session'").bind(Date.now()+60000).run();assert.equal((await call()).status,200);
   await DB.prepare("UPDATE session SET expiresAt=? WHERE id='fixture-session'").bind(new Date(Date.now()+60000).toISOString()).run();
   assert.equal((await call({}, {},{issuedAt:proof.issuedAt+1})).status,403);
   await DB.prepare("UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=?").bind(owner).run();
   assert.equal((await call(revise({expectedRevision:3}))).status,403);
   await DB.prepare("UPDATE operator_native_proof SET epoch=2 WHERE session_id='fixture-session'").run(); // synthetic only
   await DB.prepare("UPDATE twoFactor SET verified=0 WHERE userId=?").bind(owner).run();
   assert.equal((await call(revise({expectedRevision:3}))).status,403);
   assert.equal(await count('operator_native_price_versions'),rows);assert.equal(await count('operator_native_pricing_audit'),audit+1);
   await DB.prepare("UPDATE twoFactor SET verified=1 WHERE userId=?").bind(owner).run();
   await DB.prepare("UPDATE operator_native_proof SET epoch=(SELECT epoch FROM operator_native_subject WHERE user_id=?) WHERE session_id='fixture-session'").bind(owner).run(); // synthetic only
 });
 await t.test('separate edit revoke, scope epoch and full subject deactivation',async()=>{
  await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE action='pricing.edit' AND subject=?").bind(Date.now(),owner).run();
  assert.equal((await call(revise({expectedRevision:3}))).status,403);assert.equal((await call()).status,200);
  await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=NULL,granted_at=? WHERE action='pricing.edit' AND subject=?").bind(Date.now()+100,owner).run();
  assert.equal((await call(revise({expectedRevision:3}))).status,403);
  await DB.prepare("UPDATE operator_native_subject SET active=0 WHERE user_id=?").bind(owner).run();
  assert.equal((await call()).status,403);
  await DB.prepare("UPDATE operator_native_subject SET active=1 WHERE user_id=?").bind(owner).run();
  assert.equal((await call()).status,403);
  assert.equal((await call(revise({expectedRevision:3}))).status,403);
 });
});
