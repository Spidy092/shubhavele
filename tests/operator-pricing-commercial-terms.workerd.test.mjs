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
test('optional local private commercial draft terms: unchanged legacy path, exact immutable versions and CAS',async t=>{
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

 const gate={APP_ENV:'development',AUTH_LOCAL_DEV:'true',OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true'};
 const termKeys=['taxTreatment','taxRateBasisPoints','initialHostingMonths','renewalAmountPaisa','renewalMonths'];
 const unset={taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:null,renewalAmountPaisa:null,renewalMonths:null};
 const terms=(extra={})=>revise({offerId:'standard-invitation',amountPaisa:12345,storageBytes:null,photoCount:null,...unset,...extra});
 const readHistory=(offerId,flags=gate)=>call({action:'history',offerId,beforeRevision:null},flags);
 const emptyTerms=row=>{for(const k of termKeys)assert.equal(row[k],null,k);assert.equal(row.termsDraftRecorded,false);assert.equal(row.initialHostingStartBasis,null);};
 const assertHeld=row=>{assert.equal(row.state,'private-draft');assert.equal(row.publicDisplay,false);assert.equal(row.liveCheckout,false);assert.equal(row.currency,'INR');assert.equal(row.hostingDays,null);};
 const rows=()=>count('operator_native_price_versions');
 await grant('pricing.read');

 await t.test('legacy migration and flag off remain compatible; missing optional schema fails closed',async()=>{
  const legacy=await call();assert.equal(legacy.status,200);const data=await legacy.json();
  assert.equal(Object.hasOwn(data,'termsDraftEnabled'),false);assert.equal(data.checkoutEnabled,false);
  assert.equal(data.offers.length,manifest.offers.length);
  for(const item of data.offers){assertHeld(item);assert.equal(Object.hasOwn(item,'taxRateBasisPoints'),false);assert.equal(item.taxTreatment,null);}
  assert.equal((await call({},gate)).status,503);
  assert.equal((await call(terms(),gate)).status,503);
  assert.equal((await call(terms())).status,400);assert.equal(await rows(),12);
  await grant('pricing.edit');
  assert.equal((await call(terms(),gate)).status,503);assert.equal(await rows(),12);
  const old=await call(revise());assert.equal(old.status,201);assert.equal((await old.json()).offer.revision,2);assert.equal(await rows(),13);
 });
 const legacyRows=(await DB.prepare('SELECT offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,actor_subject,reason,operation,recorded_at FROM operator_native_price_versions ORDER BY offer_id,revision').all()).results;
 await ddl(DB,'workers/application/optional-migrations/native-pricing/0002_private_draft_terms.sql');

 await t.test('optional local migration preserves prior rows and exposes only explicit unset values',async()=>{
  const oldRows=(await DB.prepare('SELECT offer_id,revision,label,family,billing_basis,amount_paisa,storage_bytes,photo_count,trial_days,actor_subject,reason,operation,recorded_at FROM operator_native_price_versions ORDER BY offer_id,revision').all()).results;
  assert.deepEqual(oldRows,legacyRows);
  const r=await call({},gate);assert.equal(r.status,200);const data=await r.json();
  assert.equal(data.termsDraftEnabled,true);assert.equal(data.canEditDrafts,true);assert.equal(data.checkoutEnabled,false);
  for(const item of data.offers){emptyTerms(item);assertHeld(item);}
  const legacy=await call({}, {...gate,APP_ENV:'production'});assert.equal(legacy.status,200);const old=await legacy.json();
  assert.equal(Object.hasOwn(old,'termsDraftEnabled'),false);assert.equal(Object.hasOwn(old.offers[0],'renewalMonths'),false);
  assert.equal((await call(terms(),{...gate,APP_ENV:'production'})).status,400);
  assert.equal((await call(terms(),{...gate,AUTH_LOCAL_DEV:'false'})).status,400);
  assert.equal((await call({action:'activate'},gate)).status,400);assert.equal(await rows(),13);
 });
 await t.test('reject incomplete, malformed, unsupported or inferred terms before writing',async()=>{
  for(const changes of [
   {taxTreatment:'exclusive'}, {taxRateBasisPoints:0}, {taxTreatment:'not-applicable',taxRateBasisPoints:0},
   {taxTreatment:'inclusive',taxRateBasisPoints:-1},{taxTreatment:'inclusive',taxRateBasisPoints:1.25},
   {taxTreatment:'inclusive',taxRateBasisPoints:'0'},{taxTreatment:'invented'},
   {initialHostingMonths:13},{initialHostingMonths:0},{initialHostingMonths:'12'},
   {initialHostingMonths:12,renewalMonths:6},{initialHostingMonths:12,renewalAmountPaisa:0},
   {renewalMonths:6,renewalAmountPaisa:0},
   {offerId:'printable-invitation',initialHostingMonths:12},{offerId:'animated-save-the-date',initialHostingMonths:12},
   {offerId:'studio-pro',initialHostingMonths:12},{offerId:'studio-trial',taxTreatment:'not-applicable'},
   {initialHostingStartBasis:'payment_confirmation'}
  ])assert.equal((await call(terms(changes),gate)).status,400,JSON.stringify(changes));
  const absent=terms();delete absent.taxTreatment;assert.equal((await call(absent,gate)).status,400);
  assert.equal(await rows(),13);
 });
 const body=terms({taxTreatment:'inclusive',taxRateBasisPoints:0,initialHostingMonths:12,renewalAmountPaisa:0,renewalMonths:6});
 await t.test('explicit fictional zero differs from unset; append and exact replay preserve immutable history',async()=>{
  const first=await call(body,gate);assert.equal(first.status,201);const payload=await first.json();const saved=payload.offer;
  assert.equal(payload.replayed,false);assert.equal(saved.revision,2);assertHeld(saved);
  for(const k of termKeys)assert.equal(saved[k],body[k]);
  assert.equal(saved.termsDraftRecorded,true);assert.equal(saved.initialHostingStartBasis,'first-successful-publication');
  assert.equal(saved.amountPaisa,12345);assert.equal(await rows(),14);
  const history=await readHistory(body.offerId);assert.equal(history.status,200);const {offers}=await history.json();
  assert.deepEqual(offers.map(o=>o.revision),[2,1]);assert.deepEqual(offers[0],saved);emptyTerms(offers[1]);assertHeld(offers[1]);
  assert.equal(offers[1].amountPaisa,manifest.offers.find(o=>o.id===body.offerId).amountPaisa);
  const replay=await call(body,gate);assert.equal(replay.status,200);assert.deepEqual(await replay.json(),{offer:saved,replayed:true});
  for(const changes of [{taxRateBasisPoints:1},{renewalAmountPaisa:1},{renewalMonths:7},{...unset},{amountPaisa:12346}]){
   assert.equal((await call({...body,...changes},gate)).status,409);
  }
  assert.equal((await call(terms(),gate)).status,409);assert.equal(await rows(),14);
  // A disabled legacy caller cannot acknowledge a different-shaped operation
  // or remove the recorded terms by silently creating an unmarked successor.
  const legacyReplay={...body};for(const k of termKeys)delete legacyReplay[k];
  assert.equal((await call(legacyReplay)).status,409);
  assert.equal((await call({...legacyReplay,expectedRevision:2,operation:crypto.randomUUID()})).status,503);
  assert.equal(await rows(),14);
  await assert.rejects(DB.prepare("UPDATE operator_native_price_versions SET tax_rate_basis_points=7 WHERE offer_id='standard-invitation' AND revision=2").run(),/immutable/i);
  await assert.rejects(DB.prepare("DELETE FROM operator_native_price_versions WHERE offer_id='standard-invitation' AND revision=2").run(),/immutable/i);
 });
 await t.test('explicitly revised unset terms do not alter prior zero; CAS race has one immutable successor',async()=>{
  const clear=terms({expectedRevision:2,initialHostingMonths:12});
  const r=await call(clear,gate);assert.equal(r.status,201);const v3=(await r.json()).offer;
  assert.equal(v3.revision,3);assert.equal(v3.taxTreatment,null);assert.equal(v3.taxRateBasisPoints,null);assert.equal(v3.renewalAmountPaisa,null);assert.equal(v3.renewalMonths,null);
  assert.equal(v3.termsDraftRecorded,true);assert.equal(v3.initialHostingStartBasis,'first-successful-publication');
  const racers=[terms({expectedRevision:3,initialHostingMonths:12,renewalAmountPaisa:111,renewalMonths:3}),terms({expectedRevision:3,initialHostingMonths:12,renewalAmountPaisa:222,renewalMonths:3})];
  const attempts=await Promise.all(racers.map(b=>call(b,gate)));assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409]);
  const {offers}=await (await readHistory(body.offerId)).json();
  assert.deepEqual(offers.map(o=>o.revision),[4,3,2,1]);assert.ok([111,222].includes(offers[0].renewalAmountPaisa));
  assert.deepEqual(offers[1],v3);assert.equal(offers[2].renewalAmountPaisa,0);assert.equal(offers[2].taxRateBasisPoints,0);emptyTerms(offers[3]);assert.equal(await rows(),16);
 });
 await t.test('existing edit scope denial and atomic audit rollback preserve all versions',async()=>{
  const request=terms({expectedRevision:4,initialHostingMonths:12,taxTreatment:'not-applicable'});
  await DB.prepare("CREATE TRIGGER fixture_reject_terms_audit BEFORE INSERT ON operator_native_pricing_audit WHEN NEW.reason LIKE 'draft_revision:%' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  assert.equal((await call(request,gate)).status,503);assert.equal(await rows(),16);
  await DB.prepare('DROP TRIGGER fixture_reject_terms_audit').run();
  await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE subject=? AND action='pricing.edit'").bind(Date.now(),owner).run();
  assert.equal((await call(request,gate)).status,403);assert.equal(await rows(),16);
  const read=await call({},gate);assert.equal(read.status,200);assert.equal((await read.json()).canEditDrafts,false);
  // Historical fixture grant remains revoked, so stop here rather than
  // manufacture a fresh operator proof or an authorization bypass.
 });
});
