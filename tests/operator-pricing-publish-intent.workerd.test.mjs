import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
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
test('local verified read plus distinct Publish scope, immutable exact current selection and separate public CAS',async t=>{
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('privatePricing','fictional-private-intent'),worker('publicWriter','fictional-public-intent'),worker('publicReader','fictional-public-intent')]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','privatePricing'),writerDB=await mf.getD1Database('DB','publicWriter'),readerDB=await mf.getD1Database('DB','publicReader');
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(writerDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',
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
 const first=publish(2);
 assert.deepEqual(await call(first),scopeDenied);
 await grant('pricing.read');
 assert.deepEqual(await call(first),scopeDenied);
 await grant('pricing.edit');
 const saved=await executeNativePricing(env,proof,save(1));assert.equal(saved.status,201);
 const private1=(await saved.json()).offer;assert.equal(private1.revision,2);assert.equal(private1.state,'private-draft');assert.equal(private1.publicDisplay,false);assert.equal(private1.liveCheckout,false);
 assert.deepEqual(await call(first),scopeDenied);assert.deepEqual(await counts(),[0,0]);
 // Provision ONLY a disposable synthetic role row directly, never by command.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.deepEqual(await call(first,{APP_ENV:'production'}),scopeDenied);
 assert.deepEqual(await call(first,{TEST_OPERATOR_PRICING_PUBLISH_INTENT:'disabled'}),scopeDenied);
 assert.deepEqual(await call(first,{}, {...proof,sessionId:'not-fixture-session'}),scopeDenied);
 assert.deepEqual(await call(first,{}, {...proof,subject:'not-fixture-owner'}),scopeDenied);
 assert.deepEqual(await call(first,{}, {...proof,expiresAt:Date.now()-1}),scopeDenied);
 assert.deepEqual(await call(first,{}, {...proof,expiresAt:proof.expiresAt+1}),scopeDenied);
 assert.deepEqual(await call({...first,terms:{sellingAmountPaisa:1}}),{ok:false,error:'invalid_command'});
 assert.deepEqual(await call(publish(1)),{ok:false,error:'conflict_or_unapproved_draft'});
 assert.deepEqual(await call({...first,offerId:'studio-pro'}),{ok:false,error:'invalid_command'});
 assert.deepEqual(await counts(),[0,0]);
 const selected=await call(first);assert.equal(selected.ok,true);assert.equal(selected.state,'selection-recorded');
 assert.deepEqual(selected.receipt,{offerId,privateRevision:2,expectedPublicVersion:0,operationId:first.operationId,replayed:false,
  terms:{currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}});
 assert.deepEqual(await counts(),[1,0]);assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});
 assert.deepEqual(await call(first),{...selected,receipt:{...selected.receipt,replayed:true}});
 assert.deepEqual(await call({...first,privateRevision:3}),{ok:false,error:'operation_conflict'});
 assert.deepEqual(await call({...first,expectedPublicVersion:1}),{ok:false,error:'operation_conflict'});
 // ONLY the test's separate explicit fixture delivery uses the journal's own CAS.
 // No production cross-D1 delivery or revocation protocol is provided by this module.
 const deliver=r=>writer.apply(r.offerId,{action:'publish',expectedVersion:r.expectedPublicVersion,operationId:r.operationId,terms:r.terms});
 // Inject transport failure at the boundary around an actual native D1 batch.
 const privateSnapshot=async()=>({selections:(await DB.prepare('SELECT * FROM local_pricing_publish_intents ORDER BY operation_id').all()).results,
    history:await (await executeNativePricing(env,proof,{action:'history',offerId,beforeRevision:null})).json()});
 const initialPrivate=await privateSnapshot();
 let commits=0;
 const failBefore=publicStore({...pubEnv,DB:{prepare:writerDB.prepare.bind(writerDB),batch:async()=>{throw Error('fixture unavailable before native batch');}}});
 const failAfter=publicStore({...pubEnv,DB:{prepare:writerDB.prepare.bind(writerDB),batch:async statements=>{await writerDB.batch(statements);commits++;throw Error('fixture ACK lost after native commit');}}});
 const command=r=>({action:'publish',expectedVersion:r.expectedPublicVersion,operationId:r.operationId,terms:r.terms});
 assert.deepEqual(await failBefore.apply(offerId,command(selected.receipt)),{ok:false,error:'unavailable'});
 assert.deepEqual(await counts(),[1,0]);assert.deepEqual(await privateSnapshot(),initialPrivate);
 assert.deepEqual(await failAfter.apply(offerId,command(selected.receipt)),{ok:false,error:'unavailable'});
 assert.equal(commits,1);assert.deepEqual(await counts(),[1,1]);
 assert.deepEqual(await privateSnapshot(),initialPrivate);
 assert.equal((await reader.readCurrent(offerId)).version,1);
 assert.deepEqual(await deliver(selected.receipt),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 assert.deepEqual(await privateSnapshot(),initialPrivate);
 assert.deepEqual(await writer.apply(offerId,command({...selected.receipt,terms:{...selected.receipt.terms,sellingAmountPaisa:17240}})),{ok:false,error:'operation_conflict'});
 assert.deepEqual(await counts(),[1,1]);
 const public1=await reader.readCurrent(offerId);assert.deepEqual(public1,{state:'available',offerId,version:1,...selected.receipt.terms});
 const saved2=await executeNativePricing(env,proof,save(2,18347,18347));assert.equal(saved2.status,201);
 assert.equal((await saved2.json()).offer.revision,3);assert.deepEqual(await reader.readCurrent(offerId),public1);
 assert.deepEqual(await counts(),[1,1]);
 assert.deepEqual(await call(publish(2,1)),{ok:false,error:'conflict_or_unapproved_draft'});
 // Revoke Edit: read+Publish remains independently authorized, while Save is denied.
 await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE subject=? AND action='pricing.edit'").bind(Date.now(),subject).run();
 assert.equal((await executeNativePricing(env,proof,save(3))).status,403);
 const stale=await call(publish(3,0));assert.equal(stale.ok,true);
 assert.deepEqual(await deliver(stale.receipt),{ok:false,error:'version_conflict'});
 assert.deepEqual(await reader.readCurrent(offerId),public1);
 const next=await call(publish(3,1));assert.equal(next.ok,true);assert.equal(next.receipt.terms.sellingAmountPaisa,18347);
 assert.deepEqual(await deliver(next.receipt),{ok:true,receipt:{version:2,state:'published',replayed:false}});
 const public2=await reader.readCurrent(offerId);assert.deepEqual(public2,{...public1,version:2,sellingAmountPaisa:18347,referenceAmountPaisa:null});
 assert.deepEqual(await counts(),[3,2]);
 const laterPrivate=await privateSnapshot();
 assert.deepEqual(await deliver(selected.receipt),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 assert.deepEqual(await reader.readCurrent(offerId),public2);
 assert.deepEqual(await privateSnapshot(),laterPrivate);assert.deepEqual(await counts(),[3,2]);
 t.diagnostic('Native distinct D1: pre-batch failure leaves public empty; post-commit lost ACK leaves public version 1; exact retry receipts version 1 without private writes; newer version 2 remains current on older replay.');
 // Same-grant revocation blocks even exact replay; no mutation on denial.
 await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),subject).run();
 assert.deepEqual(await call(first),scopeDenied);assert.deepEqual(await call(publish(3,2)),scopeDenied);
 assert.deepEqual(await counts(),[3,2]);assert.deepEqual(await reader.readCurrent(offerId),public2);
 await assert.rejects(DB.prepare('UPDATE local_pricing_publish_intents SET selling_amount_paisa=1 WHERE operation_id=?').bind(first.operationId).run(),/Immutable local publication selection/);
 await assert.rejects(DB.prepare('DELETE FROM local_pricing_publish_intents WHERE operation_id=?').bind(first.operationId).run(),/Immutable local publication selection/);
 const hist=await executeNativePricing(env,proof,{action:'history',offerId,beforeRevision:null});assert.equal(hist.status,200);
 const history=(await hist.json()).offers;assert.deepEqual(history.map(o=>o.revision),[3,2,1]);
 assert.ok(history.every(o=>o.state==='private-draft'&&o.publicDisplay===false&&o.liveCheckout===false));
 for(const k of ['privateRevision','actor_subject','operationId','expectedPublicVersion','taxRateBasisPoints','liveCheckout'])assert.equal(Object.hasOwn(public2,k),false);
 t.diagnostic('Actual disposable local D1 authority/selection and separate journal CAS, fictional scope provisioning only, no public route or delivery protocol.');
});
