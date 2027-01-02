import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {commitLocalPricingAtomicDecision as commit} from '../tools/rehearsal/operator-pricing-atomic-decision.mjs';
import {createLocalAtomicOfferMaterializer as materializer} from '../tools/rehearsal/operator-pricing-atomic-delivery.mjs';
import {createLocalCustomerQuoteCandidateReader as candidateReader} from '../tools/rehearsal/customer-atomic-quote-candidate.mjs';

async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;
  buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
test('isolated quote candidate freezes only current materialized offer terms from the same fictional draft scope',{timeout:120000},async t=>{
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('privatePricing','fictional-private-atomic-decision'),worker('publicJournal','fictional-atomic-public')]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','privatePricing'),publicDB=await mf.getD1Database('DB','publicJournal');
 // Exact existing #763 synthetic local proof fixture, not an actual role,
 // login or production operation. Distinct fictional journal only; no product route or provider.
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-atomic-decision.local.sql');
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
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
 const deliveryEnv={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DELIVERY:'enabled',ATOMIC_PRICING_AUTHORITY:DB,PUBLIC_OFFER_JOURNAL:publicDB};
 const rel=materializer(deliveryEnv,offerId);assert.ok(rel);
 const publish=(revision,version=0)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239,reference=28613)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:reference,advertisedTotalTaxInclusive:true});
 const call=(command,overrides={},p=proof)=>record({...env,...overrides},p,command);
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();
 // Explicit local read-only candidate gate. No Customer identity, order,
 // transaction, real offer or entitlement fixture is created.
 const scope={invitationId:'fixture-invitation',draftRevisionId:'fixture-draft-revision',offerId};
 const quoteEnv={...deliveryEnv,TEST_CUSTOMER_ATOMIC_QUOTE_CANDIDATE:'enabled'};
 const read=candidateReader(quoteEnv,scope);assert.equal(typeof read,'function');
 assert.equal(candidateReader({...quoteEnv,TEST_CUSTOMER_ATOMIC_QUOTE_CANDIDATE:'off'},scope),null);
 assert.equal(candidateReader({...quoteEnv,APP_ENV:'production'},scope),null);
 assert.equal(candidateReader({...quoteEnv,TEAM_TEST_ONLY:'true'},scope),null);
 assert.equal(candidateReader({...quoteEnv,ATOMIC_PRICING_AUTHORITY:null},scope),null);
 assert.equal(candidateReader(quoteEnv,{...scope,clientAmountPaisa:100}),null);
 assert.equal(candidateReader(quoteEnv,{...scope,invitationId:'actual-looking-invitation'}),null);
 let evaluated=false;
 const getterScope={...scope,get offerId(){evaluated=true;return offerId;}};
 assert.equal(candidateReader(quoteEnv,getterScope),null);assert.equal(evaluated,false);
 assert.equal(candidateReader(quoteEnv,new Proxy(scope,{})),null);
 const mutableScope={...scope};const copiedReader=candidateReader(quoteEnv,mutableScope);assert.equal(typeof copiedReader,'function');
 mutableScope.invitationId='fixture-changed-invitation';mutableScope.draftRevisionId='fixture-changed-revision';mutableScope.offerId='premium-invitation';
 const off={state:'unavailable'},changed={state:'review-required',reason:'offer-changed'};
 const expected=(version,amount)=>({state:'quote-candidate',quote:{contract:'local-customer-quote-candidate/v1',invitationId:scope.invitationId,draftRevisionId:scope.draftRevisionId,offerId,offerVersion:version,currency:'INR',sellingAmountPaisa:amount,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}});
 const recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}});
 const materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 const snapshot=async()=>Promise.all([
  DB.prepare('SELECT * FROM operator_native_price_versions ORDER BY offer_id,revision').all(),
  DB.prepare('SELECT * FROM local_pricing_publish_intents ORDER BY operation_id').all(),
  DB.prepare('SELECT * FROM local_pricing_atomic_decisions ORDER BY offer_id,version').all(),
  publicDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()
 ]).then(r=>r.map(x=>x.results));
 async function observed(version,want){
  const before=await snapshot(),value=await read(version);
  assert.deepEqual(value,want);assert.ok(Object.isFrozen(value));
  if(value.quote)assert.ok(Object.isFrozen(value.quote));
  assert.deepEqual(await snapshot(),before);return value;
 }
 await observed(1,off);
 await observed(0,{state:'review-required',reason:'invalid-selection'});
 await observed('1',{state:'review-required',reason:'invalid-selection'});
 await grant('pricing.read');await grant('pricing.edit');
 // Same pre-existing #1003 synthetic fixture, not a live permission change.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 await observed(1,off);
 const first=publish(2,0);assert.equal((await call(first)).ok,true);
 await observed(1,off);
 assert.deepEqual(await commit(env,proof,first),recorded(1,'publish'));
 await observed(1,off); // private decision has not reached journal
 assert.deepEqual(await rel.materialize(1),materialized(1,'publish'));
 const candidateV1=await observed(1,expected(1,17239));
 const frozenV1=JSON.stringify(candidateV1);
 const beforeCopy=await snapshot();assert.deepEqual(await copiedReader(1),expected(1,17239));assert.deepEqual(await snapshot(),beforeCopy);
 quoteEnv.TEST_CUSTOMER_ATOMIC_QUOTE_CANDIDATE='off';await observed(1,off);
 quoteEnv.TEST_CUSTOMER_ATOMIC_QUOTE_CANDIDATE='enabled';await observed(1,expected(1,17239));
 assert.throws(()=>{candidateV1.quote.sellingAmountPaisa=0;},TypeError);
 assert.equal(Object.hasOwn(candidateV1.quote,'referenceAmountPaisa'),false);
 assert.equal(Object.hasOwn(candidateV1.quote,'taxRateBasisPoints'),false);
 await observed(2,changed);
 // A newer private Save and selection alone never reprice a current candidate.
 assert.equal((await executeNativePricing(env,proof,save(2,18347,18347))).status,201);
 await observed(1,expected(1,17239));
 const next=publish(3,1);assert.equal((await call(next)).ok,true);
 await observed(1,expected(1,17239));
 assert.deepEqual(await commit(env,proof,next),recorded(2,'publish'));
 // New decision exists but materialization is behind: neither expected version
 // can issue a fresh candidate from the stale journal.
 await observed(1,off);await observed(2,off);
 assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
 await observed(1,changed);
 const candidateV2=await observed(2,expected(2,18347));
 const frozenV2=JSON.stringify(candidateV2);
 assert.equal(JSON.stringify(candidateV1),frozenV1);
 const remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
 assert.deepEqual(await commit(env,proof,remove),recorded(3,'withdraw'));
 await observed(1,off);await observed(2,off);await observed(3,off);
 assert.deepEqual(await rel.materialize(3),materialized(3,'withdraw'));
 await observed(2,off);await observed(3,off);
 assert.equal(JSON.stringify(candidateV1),frozenV1);assert.equal(JSON.stringify(candidateV2),frozenV2);
 const finalRows=await snapshot();assert.equal(finalRows[2].length,3);assert.equal(finalRows[3].length,3);
 t.diagnostic('Disposable native private decision and distinct public journal: frozen exact local quote candidate v1/v2; private Save/selection remains invisible; authority/journal lag and withdrawal reject new candidates; old primitive snapshots immutable, no candidate read mutation, no live transaction or checkout. AT-C08 bounded stale-version observation only; no formal acceptance, durable paid order or expiry policy.');
});
