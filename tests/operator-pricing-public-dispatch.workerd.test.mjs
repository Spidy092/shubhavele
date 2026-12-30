import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {dispatchLocalPricingPublication as dispatch} from '../tools/rehearsal/operator-pricing-public-dispatch.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';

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
test('local trusted pricing dispatch joins exact selected revision with distinct public D1, actual Customer catalogue and uncertain ACK reconciliation',{timeout:120000},async t=>{
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database}});
 const origin='https://localhost:8788';
 const {outputFiles}=await build({stdin:{
  contents:"import {createLocalPublicOfferApp} from './tools/rehearsal/public-invitation-offer-app-entry.mjs'; export default createLocalPublicOfferApp('standard-invitation');",
  resolveDir:fileURLToPath(new URL('..',import.meta.url))},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[];
 const customerSpec={name:'customer',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
  bindings:{APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',TEST_PUBLIC_OFFER_APP_READ:'enabled'},
  d1Databases:{DB:'fictional-private-intent',PUBLIC_OFFER_JOURNAL:'fictional-public-intent'},outboundService:'no-egress'};
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('privatePricing','fictional-private-intent'),worker('publicWriter','fictional-public-intent'),worker('publicReader','fictional-public-intent'),customerSpec,
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const DB=await mf.getD1Database('DB','privatePricing'),writerDB=await mf.getD1Database('DB','publicWriter'),readerDB=await mf.getD1Database('DB','publicReader');
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(writerDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-public-dispatch.local.sql');
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',TEST_OPERATOR_PRICING_PUBLIC_DISPATCH:'enabled',
 OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:subject,
 OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const pubEnv={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
 const writer=publicStore({...pubEnv,DB:writerDB}),reader=publicStore({...pubEnv,DB:readerDB});assert.ok(writer&&reader);
 const offerId='standard-invitation';
 const publish=(revision,version=0)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239,reference=28613)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:reference,advertisedTotalTaxInclusive:true});
 const call=(command,overrides={},p=proof)=>record({...env,...overrides},p,command);
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();
 const counts=async()=>[(await DB.prepare('SELECT COUNT(*) n FROM local_pricing_publish_intents').first()).n,(await readerDB.prepare('SELECT COUNT(*) n FROM local_public_offer_journal').first()).n];
 assert.equal((await readerDB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_pricing_publish_intents'").first()).n,0);
 assert.equal((await DB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_public_offer_journal'").first()).n,0);
 const customer=await mf.getWorker('customer');
 const unavailable={state:'unavailable'};
 const dto=(version,sellingAmountPaisa,referenceAmountPaisa)=>({state:'available',offerId,version,currency:'INR',sellingAmountPaisa,referenceAmountPaisa,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
 let baseline;
 async function catalogue(expected){
  // Actual signed-out Customer API; no cookie/identity/payment input. The read
  // must not change any of the selected private or immutable public rows.
  const snapshot=async()=>Promise.all([
   DB.prepare('SELECT * FROM operator_native_price_versions ORDER BY offer_id,revision').all(),
   DB.prepare('SELECT * FROM local_pricing_publish_intents ORDER BY operation_id').all(),
   DB.prepare('SELECT * FROM local_pricing_public_dispatch ORDER BY operation_id').all(),
   readerDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()
  ]).then(r=>r.map(x=>x.results));
  const before=await snapshot();
  const response=await customer.fetch(origin+'/api/templates');
  assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  const raw=await response.text();assert.doesNotMatch(raw,/fixture-owner|fixture-session|operation_id|fingerprint|privateRevision|actor_subject/);
  const {publicInvitationOffer,...rest}=JSON.parse(raw);assert.deepEqual(publicInvitationOffer,expected);
  assert.ok(rest.templates.some(x=>x.id==='naadu'));assert.equal(rest.checkoutEnabled,false);assert.equal(rest.sandboxPrice,null);
  assert.equal(Object.hasOwn(rest,'hostingOffer'),false);
  if(baseline===undefined)baseline=rest;else assert.deepEqual(rest,baseline);
  assert.deepEqual(await snapshot(),before);
 }
 await catalogue(unavailable);
 const first=publish(2);
 const run=(cmd,store=writer,p=proof,override={})=>dispatch({...env,...override},p,cmd,store);
 const withdrawal=(version)=>({action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const dispatchCount=async()=> (await DB.prepare('SELECT COUNT(*) n FROM local_pricing_public_dispatch').first()).n;
 // Every initial fence test must reach the actual private D1 batch, record no
 // immutable dispatch, and not even ask the separate public journal to read.
 async function deniedInitial(command,expected,candidateProof=proof,beforeBatch=async()=>{}){
  const before=await dispatchCount(),journal=await counts();let batches=0,publicCalls=0;
  const localDB={prepare:DB.prepare.bind(DB),async batch(statements){batches++;await beforeBatch();return DB.batch(statements);}};
  const noPublic={reconcile:async()=>{publicCalls++;throw Error('denied private intent must not reconcile');},
   apply:async()=>{publicCalls++;throw Error('denied private intent must not apply');}};
  assert.deepEqual(await run(command,noPublic,candidateProof,{DB:localDB}),expected);
  assert.equal(batches,1);assert.equal(publicCalls,0);assert.equal(await dispatchCount(),before);
  assert.deepEqual(await counts(),journal);
  assert.equal(await DB.prepare('SELECT operation_id FROM local_pricing_public_dispatch WHERE operation_id=?').bind(command.operationId).first(),null);
 }
 assert.deepEqual(await run(first),scopeDenied);
 await grant('pricing.read');await grant('pricing.edit');
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 await catalogue(unavailable);assert.deepEqual(await run(first),scopeDenied);await catalogue(unavailable);
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.deepEqual(await run(first,writer,proof,{APP_ENV:'production'}),scopeDenied);
 assert.deepEqual(await run(first,writer,proof,{TEST_OPERATOR_PRICING_PUBLIC_DISPATCH:'off'}),scopeDenied);
 assert.deepEqual(await run(first),{ok:false,error:'conflict_or_unapproved_draft'});
 assert.deepEqual(await run({...first,terms:{sellingAmountPaisa:1}}),{ok:false,error:'invalid_command'});
 assert.equal(await dispatchCount(),0);assert.deepEqual(await counts(),[0,0]);
 const selected=await call(first);assert.equal(selected.ok,true);await catalogue(unavailable);
 // Current exact proof passes the JavaScript precheck, then really expires
 // before the initial native D1 transaction (not a mocked database result).
 const shortProof={...proof,expiresAt:Date.now()+1500};
 await DB.prepare('UPDATE operator_native_proof SET expires_ms=? WHERE session_id=?').bind(shortProof.expiresAt,sessionId).run();
 try{
  await deniedInitial(first,scopeDenied,shortProof,async()=>{
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,shortProof.expiresAt-Date.now()+30)));
  });
 }finally{
  await DB.prepare('UPDATE operator_native_proof SET expires_ms=? WHERE session_id=?').bind(proof.expiresAt,sessionId).run();
 }
 await catalogue(unavailable);
 // Pre-commit uncertainty must not be reported as successful; later explicit caller retry is fresh.
 let writes=0;
 const before={reconcile:writer.reconcile,apply:async()=>{writes++;throw Error('fixture before native commit');}};
 assert.deepEqual(await run(first,before),{ok:false,error:'retry_requires_fresh_revalidation'});
 assert.equal(writes,1);assert.deepEqual(await counts(),[1,0]);assert.equal(await dispatchCount(),1);await catalogue(unavailable);
 const after={reconcile:writer.reconcile,apply:async(id,cmd)=>{writes++;await writer.apply(id,cmd);throw Error('fixture lost after actual commit');}};
 const recorded={ok:true,state:'recorded-current',receipt:{version:1,state:'published'}};
 assert.deepEqual(await run(first,after),recorded);assert.equal(writes,2);
 assert.deepEqual(await counts(),[1,1]);assert.equal(await dispatchCount(),1);
 const initial=await reader.readCurrent(offerId);assert.equal(initial.sellingAmountPaisa,17239);await catalogue(dto(1,17239,28613));
 assert.deepEqual(await run(first,after),recorded);assert.equal(writes,2);
 assert.deepEqual(await run({...first,expectedPublicVersion:1}),{ok:false,error:'operation_conflict'});
 // Old private selection cannot deliver after a new private revision appears.
 const stale=publish(2,1);assert.equal((await call(stale)).ok,true);
 const neverDispatchedStale=publish(2,1);assert.equal((await call(neverDispatchedStale)).ok,true);
 const changeBehindRead={reconcile:async(id,cmd)=>{const r=await writer.reconcile(id,cmd);
   assert.equal((await executeNativePricing(env,proof,save(2,18347,18347))).status,201);return r;},
   apply:async()=>{assert.fail('stale private selection must not reach public apply');}};
 assert.deepEqual(await run(stale,changeBehindRead),{ok:false,error:'stale_private_selection'});
 assert.deepEqual(await reader.readCurrent(offerId),initial);assert.deepEqual(await counts(),[3,1]);await catalogue(dto(1,17239,28613));
 // Another exact selection never acquired a dispatch record: the latest
 // private revision changed before its first actual private transaction.
 await deniedInitial(neverDispatchedStale,{ok:false,error:'conflict_or_unapproved_draft'});
 await catalogue(dto(1,17239,28613));
 const next=publish(3,1);assert.equal((await call(next)).ok,true);await catalogue(dto(1,17239,28613));
 assert.deepEqual(await run(next),{ok:true,state:'recorded-current',receipt:{version:2,state:'published'}});
 const current=await reader.readCurrent(offerId);assert.equal(current.sellingAmountPaisa,18347);await catalogue(dto(2,18347,null));
 assert.deepEqual(await run(first,after),{ok:true,state:'recorded-superseded',receipt:{version:1,state:'published'}});
 assert.equal(writes,2);assert.deepEqual(await reader.readCurrent(offerId),current);await catalogue(dto(2,18347,null));
 // Explicit withdrawal has distinct operation and expected public version; stale CAS cannot withdraw.
 assert.deepEqual(await run(withdrawal(1)),{ok:false,error:'version_conflict'});
 assert.deepEqual(await reader.readCurrent(offerId),current);await catalogue(dto(2,18347,null));
 const remove=withdrawal(2);
 assert.deepEqual(await run(remove),{ok:true,state:'recorded-current',receipt:{version:3,state:'withdrawn'}});
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});await catalogue(unavailable);
 assert.deepEqual(await run(remove,after),{ok:true,state:'recorded-current',receipt:{version:3,state:'withdrawn'}});
 assert.equal(writes,2);
 // Actual D1 revocation after reconciliation but before the final private recheck.
 const revokedAfterRead=publish(3,3);assert.equal((await call(revokedAfterRead)).ok,true);
 const revoke={reconcile:async(id,cmd)=>{const r=await writer.reconcile(id,cmd);
   await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),subject).run();return r;},
   apply:async()=>assert.fail('revoked scope must not reach actual public apply')};
 assert.deepEqual(await run(revokedAfterRead,revoke),scopeDenied);
 assert.deepEqual(await run(remove,after),scopeDenied);
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});
 assert.deepEqual(await counts(),[5,3]);assert.equal(writes,2);await catalogue(unavailable);
 // New explicit operation arrives with an already revoked native Publish
 // scope. Its first real D1 transaction cannot record even a private intent.
 await deniedInitial(withdrawal(3),scopeDenied);
 await catalogue(unavailable);
 await assert.rejects(DB.prepare('UPDATE local_pricing_public_dispatch SET expected_public_version=7 WHERE operation_id=?').bind(first.operationId).run(),/immutable/i);
 await assert.rejects(DB.prepare('DELETE FROM local_pricing_public_dispatch WHERE operation_id=?').bind(first.operationId).run(),/immutable/i);
 t.diagnostic('Distinct native D1: explicit immutable dispatch, pre/post ACK uncertainty, exact observed receipt, stale private revision and revoked scope rechecked before actual apply; explicit withdrawal, newer public CAS and historical replay preserved. Initial private D1 batch rejects newly expired proof, stale never-dispatched selection and revoked scope without writing or reading separate public journal. Cross-binding race NOT claimed closed. Actual same-fixture signed-out Customer catalogue exact current DTO at all boundaries, unchanged checkout/catalogue, no private residue, no egress/read mutation.');
});
