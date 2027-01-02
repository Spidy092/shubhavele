import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {commitLocalPricingAtomicDecision as commit,reconcileLocalPricingAtomicDecision as reconcile} from '../tools/rehearsal/operator-pricing-atomic-decision.mjs';

async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;
  buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
const scopeDenied={ok:false,error:'pricing_publish_scope_required'};

test('disposable native D1 atomic private decision fences stale selection and same-version races; ACK recovery is not public delivery',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'privatePricing',modules:true,compatibilityDate:'2026-12-10',
  script:'export default {fetch(){return new Response(null,{status:404})}}',
  d1Databases:{DB:'fictional-private-atomic-decision'}
 }]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','privatePricing');
 // Exact existing #763 synthetic local proof fixture, not an actual role,
 // login or production operation. No public binding, route or provider.
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-atomic-decision.local.sql');
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',
 OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:subject,
 OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const offerId='standard-invitation';
 const publish=(revision,version=0)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239,reference=28613)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:reference,advertisedTotalTaxInclusive:true});
 const call=(command,overrides={},p=proof)=>record({...env,...overrides},p,command);
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();
 const rows=async()=> (await DB.prepare('SELECT * FROM local_pricing_atomic_decisions ORDER BY version').all()).results;
 const run=(cmd,overrides={})=>commit({...env,...overrides},proof,cmd);
 const see=(cmd,overrides={})=>reconcile({...env,...overrides},proof,cmd);
 const expected=(version,action,state='decision-current')=>({ok:true,state,receipt:{version,action}});
 const conflict={ok:false,error:'conflict_or_unapproved_draft'};
 const noRecord={ok:false,error:'not_recorded'};
 // This facade forwards all actual native D1 operations except the chosen
 // private INSERT completion; its test-only hook does not alter SQL/results.
 const withInsert=(intercept,batch=(statements)=>DB.batch(statements))=>({
  prepare(sql){
   const stmt=DB.prepare(sql);
   if(!/^INSERT INTO local_pricing_atomic_decisions\(/.test(sql.trim()))return stmt;
   return {bind(...args){const bound=stmt.bind(...args);return {all(){return intercept(()=>bound.all());}};}};
  },
  batch
 });
 const withdraw=version=>({action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const assertRow=(r,cmd,amount,reference)=>{
  assert.equal(r.operation_id,cmd.operationId);assert.equal(r.actor_subject,subject);
  assert.equal(r.offer_id,offerId);assert.equal(r.action,cmd.action);assert.equal(r.private_revision,cmd.privateRevision);
  assert.equal(r.version,cmd.expectedPublicVersion+1);assert.ok(Number.isSafeInteger(r.recorded_at)&&r.recorded_at>0);
  assert.equal(r.currency,cmd.action==='publish'?'INR':null);
  assert.equal(r.selling_amount_paisa,amount);assert.equal(r.reference_amount_paisa,reference);
  assert.equal(r.hosting_calendar_months,cmd.action==='publish'?12:null);
  assert.equal(r.hosting_start_basis,cmd.action==='publish'?'first-successful-publication':null);
  assert.equal(r.advertised_total_tax_inclusive,cmd.action==='publish'?1:null);
 };
 const first=publish(2,0);
 await grant('pricing.read');await grant('pricing.edit');
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 assert.deepEqual(await rows(),[]);
 assert.deepEqual(await run(first),scopeDenied);
 // Existing #763 entirely disposable synthetic scope is provisioned once.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.deepEqual(await run(first),conflict);
 assert.equal((await call(first)).ok,true);
 assert.deepEqual(await rows(),[]);assert.deepEqual(await see(first),noRecord);
 assert.deepEqual(await run(first,{TEST_OPERATOR_PRICING_ATOMIC_DECISION:undefined}),scopeDenied);
 assert.deepEqual(await run(first,{TEST_OPERATOR_PRICING_ATOMIC_DECISION:'off'}),scopeDenied);
 assert.deepEqual(await run(first,{APP_ENV:'production'}),scopeDenied);
 assert.deepEqual(await see(first,{APP_ENV:'production'}),scopeDenied);
 assert.deepEqual(await rows(),[]);
 // Actual first commit, lost write ACK, readback resolves exact immutable row.
 let firstWrites=0;
 const lostFirst=withInsert(async execute=>{firstWrites++;await execute();throw Error('fictional write ACK lost');});
 assert.deepEqual(await run(first,{DB:lostFirst}),expected(1,'publish'));
 assert.equal(firstWrites,1);assert.deepEqual(await see(first),expected(1,'publish'));
 let current=await rows();assert.equal(current.length,1);assertRow(current[0],first,17239,28613);
 const frozenFirst=current[0];
 assert.deepEqual(await run(first,{DB:lostFirst}),expected(1,'publish'));assert.equal(firstWrites,1);
 assert.deepEqual(await run({...first,expectedPublicVersion:1}),{ok:false,error:'operation_conflict'});
 // Actual deterministic pre-insert interleaving: select latest v2, hold only
 // execution of its native conditional INSERT, author v3 on the real fixture DB,
 // then execute original bound statement. No mock database result.
 const stale=publish(2,1);assert.equal((await call(stale)).ok,true);
 let staleAttempts=0;
 const newerDraft=withInsert(async execute=>{
  staleAttempts++;
  assert.equal((await executeNativePricing(env,proof,save(2,18347,18347))).status,201);
  return execute();
 });
 assert.deepEqual(await run(stale,{DB:newerDraft}),conflict);
 assert.equal(staleAttempts,1);assert.deepEqual(await see(stale),noRecord);assert.deepEqual(await rows(),[frozenFirst]);
 // Both distinct, valid selections refer to actual same private rev3 and
 // expected decision v1. Both reach actual conditional INSERT before either
 // is released. The database CAS/immutable successor permits one v2 only.
 const a=publish(3,1),b=publish(3,1);
 assert.equal((await call(a)).ok,true);assert.equal((await call(b)).ok,true);
 let arrivals=0,release;
 const ready=new Promise(r=>{release=r;});
 const competing=withInsert(async execute=>{
  if(++arrivals===2)release();
  let timer;try{await Promise.race([ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('competing native insert never arrived')),5000);})]);}
  finally{clearTimeout(timer);}
  return execute();
 });
 const settled=await Promise.all([run(a,{DB:competing}),run(b,{DB:competing})]);
 assert.equal(arrivals,2);
 assert.equal(settled.filter(x=>x.ok).length,1);
 const winner=settled[0].ok?a:b,loser=settled[0].ok?b:a;
 assert.deepEqual(settled[settled[0].ok?0:1],expected(2,'publish'));
 assert.deepEqual(settled[settled[0].ok?1:0],conflict);
 assert.deepEqual(await see(loser),noRecord);assert.deepEqual(await see(winner),expected(2,'publish'));
 current=await rows();assert.equal(current.length,2);assert.deepEqual(current[0],frozenFirst);assertRow(current[1],winner,18347,null);
 const frozenSecond=current[1];
 assert.deepEqual(await run(first),expected(1,'publish','decision-superseded'));
 assert.deepEqual(await run(withdraw(1)),conflict);assert.deepEqual(await rows(),[frozenFirst,frozenSecond]);
 // Exact withdrawal after actual commit, lost write ACK AND one failed
 // reconciliation. An explicit later call reads the canonical receipt first.
 const remove=withdraw(2);let removeWrites=0,failReadback=false;
 const lostBoth=withInsert(async execute=>{
  removeWrites++;await execute();failReadback=true;throw Error('fictional withdrawal ACK lost');
 },async statements=>{
  if(failReadback){failReadback=false;throw Error('fictional readback unavailable');}
  return DB.batch(statements);
 });
 assert.deepEqual(await run(remove,{DB:lostBoth}),{ok:false,error:'unavailable'});assert.equal(removeWrites,1);
 current=await rows();assert.equal(current.length,3);assert.deepEqual(current.slice(0,2),[frozenFirst,frozenSecond]);assertRow(current[2],remove,null,null);
 const frozenThird=current[2];
 const savedVersions=await DB.prepare('SELECT revision,amount_paisa,reference_amount_paisa FROM operator_native_price_versions WHERE offer_id=? AND revision IN (2,3) ORDER BY revision').bind(offerId).all();
 assert.deepEqual(savedVersions.results,[{revision:2,amount_paisa:17239,reference_amount_paisa:28613},{revision:3,amount_paisa:18347,reference_amount_paisa:18347}]);
 assert.deepEqual(await see(remove),expected(3,'withdraw'));
 assert.deepEqual(await run(remove,{DB:lostBoth}),expected(3,'withdraw'));assert.equal(removeWrites,1);
 assert.deepEqual(await run(first),expected(1,'publish','decision-superseded'));
 assert.deepEqual(await run(winner),expected(2,'publish','decision-superseded'));
 assert.deepEqual(await run(withdraw(3)),conflict);
 assert.deepEqual(await rows(),[frozenFirst,frozenSecond,frozenThird]);
 // Reuse the existing #763 disposable revocation control, but interleave it
 // immediately before the actual atomic statement (the previously open gap).
 const revoked=publish(3,3);assert.equal((await call(revoked)).ok,true);
 let revokedAttempts=0;
 const revokeBeforeCommit=withInsert(async execute=>{
  revokedAttempts++;
  await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),subject).run();
  return execute();
 });
 assert.deepEqual(await run(revoked,{DB:revokeBeforeCommit}),scopeDenied);
 assert.equal(revokedAttempts,1);assert.deepEqual(await see(revoked),scopeDenied);
 assert.deepEqual(await rows(),[frozenFirst,frozenSecond,frozenThird]);
 await assert.rejects(DB.prepare('UPDATE local_pricing_atomic_decisions SET recorded_at=recorded_at+1 WHERE operation_id=?').bind(first.operationId).run(),/immutable/i);
 await assert.rejects(DB.prepare('DELETE FROM local_pricing_atomic_decisions WHERE operation_id=?').bind(first.operationId).run(),/immutable/i);
 assert.deepEqual(await rows(),[frozenFirst,frozenSecond,frozenThird]);
 assert.equal((await DB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_public_offer_journal'").first()).n,0);
 t.diagnostic('Existing disposable synthetic local proof, no public journal binding; actual atomic native insert, newer private revision at execution, two competing same-version native statements, revocation at commit, exact immutable private receipts and lost ACK/readback recovery, explicit withdrawal and stale replay. No live authorization, payment or public delivery claimed.');
});
