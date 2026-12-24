import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {handleNativePricing} from '../workers/operator-access/pricing/index.mjs';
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
test('private production pricing drafts with actual D1, scope isolation, immutable history and racing writers',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pricing',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','pricing');
 for(const filename of ['0001_operator_access.sql','0002_native_dashboard.sql','0003_private_pricing.sql'])await ddl(DB,'workers/operator-access/migrations/'+filename);
 const now=Date.now()-2000;
 await DB.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(owner,now,now).run();
 await DB.prepare("INSERT INTO operator_native_dashboard_scopes(subject,granted_by,granted_at) VALUES(?,'fixture',?)").bind(owner,now).run();
 const env={DB,OPERATOR_NATIVE_PRICING_ENABLED:'true',OPERATOR_NATIVE_OWNER_ID:owner};
 const call=(body={},override={},url='https://operator.internal/native-pricing')=>handleNativePricing(new Request(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject:owner,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000,action:'catalogue',...body})}),{...env,...override});
 const grant=action=>DB.prepare("INSERT INTO operator_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const revise=(body={})=>({action:'revise',offerId:'studio-pro',expectedRevision:1,operation:crypto.randomUUID(),reason:'market-review',amountPaisa:89900,storageBytes:100e9,photoCount:null,trialDays:null,...body});
 const count=async(table)=>Number((await DB.prepare('SELECT COUNT(*) AS n FROM '+table).first()).n);
 await t.test('default-off, exact owner, private origin and scope, no dashboard-only bypass',async()=>{
  assert.equal((await call({}, {OPERATOR_NATIVE_PRICING_ENABLED:'false'})).status,403);
  assert.equal((await call({subject:'fixture-customer'})).status,403);
  assert.equal((await call({}, {}, 'https://shubhavele.life/native-pricing')).status,404);
  assert.equal((await call()).status,403);
  assert.equal((await call(revise())).status,403);
  assert.equal((await call({issuedAt:Date.now()-10_000,expiresAt:Date.now()-100})).status,403);
  assert.equal((await call({expiresAt:Date.now()+400_000})).status,403);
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
  assert.equal(await count('operator_offer_draft_versions'),12);
 });
 await t.test('edits create a new immutable draft; replay is exact and never overwrites',async()=>{
  const body=revise();let r=await call(body);assert.equal(r.status,201);assert.equal((await r.json()).offer.revision,2);
  r=await call(body);assert.equal(r.status,200);assert.equal((await r.json()).replayed,true);
  assert.equal((await call({...body,amountPaisa:88800})).status,409);
  assert.equal((await call(revise())).status,409);
  const {offers}=await (await call({action:'history',offerId:'studio-pro',beforeRevision:null})).json();
  assert.deepEqual(offers.map(x=>[x.revision,x.amountPaisa]),[[2,89900],[1,99900]]);
  assert.equal(await count('operator_offer_draft_versions'),13);
  await assert.rejects(DB.prepare("UPDATE operator_offer_draft_versions SET amount_paisa=1 WHERE offer_id='studio-pro'").run(),/immutable/i);
  await assert.rejects(DB.prepare("DELETE FROM operator_offer_draft_versions WHERE offer_id='studio-pro'").run(),/immutable/i);
 });
 await t.test('parallel revision race has exactly one winner; original survives',async()=>{
  const result=await Promise.all([call(revise({expectedRevision:2,amountPaisa:80000})),call(revise({expectedRevision:2,amountPaisa:81000}))]);
  assert.deepEqual(result.map(r=>r.status).sort(),[201,409]);assert.equal(await count('operator_offer_draft_versions'),14);
 });
 await t.test('audit failure rolls back edit and prevents private read',async()=>{
  await DB.prepare("CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON operator_audit_log WHEN NEW.reason LIKE 'draft_revision:%' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  assert.equal((await call(revise({expectedRevision:3}))).status,503);assert.equal(await count('operator_offer_draft_versions'),14);
  await DB.prepare('DROP TRIGGER fixture_reject_audit').run();
  await DB.prepare("CREATE TRIGGER fixture_reject_audit BEFORE INSERT ON operator_audit_log WHEN NEW.reason='native_pricing_catalogue' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  assert.equal((await call()).status,503);
  await DB.prepare('DROP TRIGGER fixture_reject_audit').run();
 });
 await t.test('separate edit revoke, scope epoch and full subject deactivation',async()=>{
  await DB.prepare("UPDATE operator_pricing_scopes SET revoked_at=? WHERE action='pricing.edit' AND subject=?").bind(Date.now(),owner).run();
  assert.equal((await call(revise({expectedRevision:3}))).status,403);assert.equal((await call()).status,200);
  await DB.prepare("UPDATE operator_pricing_scopes SET revoked_at=NULL,granted_at=? WHERE action='pricing.edit' AND subject=?").bind(Date.now()+100,owner).run();
  assert.equal((await call(revise({expectedRevision:3}))).status,403);
  await DB.prepare("UPDATE operator_subjects SET active=0 WHERE subject=?").bind(owner).run();
  assert.equal((await call()).status,403);
  await DB.prepare("UPDATE operator_subjects SET active=1 WHERE subject=?").bind(owner).run();
  assert.equal((await call()).status,403);
  assert.equal((await call(revise({expectedRevision:3}))).status,403);
 });
});
