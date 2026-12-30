import { enrollmentStep } from './fixtures/operator-enrollment-step.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {handleAuth,getIdentity,resolveNativeOperatorAssurance} from '../workers/application/auth.mjs';
import {createFixturePricingDispatchHandler} from './fixtures/operator-pricing-local-dispatch-http.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {handleOperatorPricing} from '../workers/application/operator-pricing.mjs';
const base='https://shubhavele.life',owner='fixture-owner';
async function ddl(db,path){
 let buf='',tr=false;for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))tr=true;
  if(s.endsWith(';')&&(!tr||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';tr=false}
 }assert.equal(buf,'');
}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
test('actual native signed-in operator local HTTP Save versus separately authorized selection, delivery, withdrawal and uncertain readback',async t=>{
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:{DB:database}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('pricing-auth','fictional-private-http'),worker('public-writer','fictional-public-http'),worker('public-reader','fictional-public-http')]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','pricing-auth'),publicDB=await mf.getD1Database('DB','public-writer'),readerDB=await mf.getD1Database('DB','public-reader');
 for(const migration of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+migration);
 for(const migration of ['operator-pricing-publish-intent.local.sql','operator-pricing-public-dispatch.local.sql'])await ddl(DB,'tools/rehearsal/migrations/'+migration);
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner'};
 const local={...env,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_HTTP_FIXTURE:'enabled',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',
 TEST_OPERATOR_PRICING_PUBLIC_DISPATCH:'enabled',OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const pubFlags={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
 const writer=publicStore({...pubFlags,DB:publicDB}),reader=publicStore({...pubFlags,DB:readerDB});
 let fault='none',writes=0,reads=0;
 const store={reconcile:async(id,cmd)=>{reads++;const result=await writer.reconcile(id,cmd);
  if(fault==='revoke'){await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),owner).run();}
  if(fault==='unknown-after'&&reads%2===0)return {status:'unavailable'};
  return result;},
 apply:async(id,cmd)=>{writes++;const r=await writer.apply(id,cmd);if(fault==='unknown-after')throw Error('fixture lost ACK');return r;}};
 const adapter=createFixturePricingDispatchHandler(env,local,store);
 const password=crypto.randomUUID()+'!A7', enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-',''),now=Date.now();
 await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(owner,owner+'@example.test','Fixture',now,now).run();
 await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),owner,'credential',owner,await hashPassword(password),now,now).run();
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(owner,await hash(enrollmentKey),now+60000).run();
 for(const action of ['pricing.read','pricing.edit'])await DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const jar=new Map(),cookie=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
 async function auth(path,data){
  const headers={cookie:cookie(),origin:base,'cf-connecting-ip':'192.0.2.55'};if(data)headers['content-type']='application/json';
  const r=await handleAuth(new Request(base+'/api/auth/'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),env);
  for(const item of r.headers.getSetCookie()){const pair=item.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i))}
  return {status:r.status,data:await r.json()};
 }
 const login=()=>auth('sign-in/email',{email:owner+'@example.test',password});
 const browse=(path='/admin/pricing/',opts={})=>handleOperatorPricing(new Request(base+path,{...opts,headers:{cookie:cookie(),'sec-fetch-site':'same-origin',...opts.headers}}),env,getIdentity);
 assert.equal((await login()).status,200);
 assert.equal((await browse()).status,403); // password session is not native assurance
 const enrollment=await auth('two-factor/enable',{password,enrollmentKey});assert.equal(enrollment.status,200);
 const otp=createOTP(base32.decode(new URL(enrollment.data.totpURI).searchParams.get('secret')));
 const enrollmentWindow=await enrollmentStep(otp);
 assert.equal((await auth('two-factor/verify-totp',{code:enrollmentWindow.code})).status,200);
 await enrollmentWindow.waitForLogin();
 await auth('sign-out',{});jar.clear();
 assert.equal((await login()).data.twoFactorRedirect,true);
 assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const offerId='standard-invitation';
 const path='/__fixture/operator/pricing/';
 const request=(name,body,headers={},method='POST')=>adapter(new Request(base+path+name,{method,headers:{cookie:cookie(),origin:base,'sec-fetch-site':'same-origin','content-type':'application/x-www-form-urlencoded',...headers},body:method==='POST'?new URLSearchParams(body):undefined}));
 const cmd=(revision,expectedPublicVersion=0)=>({action:'publish',offerId,privateRevision:String(revision),expectedPublicVersion:String(expectedPublicVersion),operationId:crypto.randomUUID()});
 const save=(revision,price='172.39',referencePrice='286.13')=>({offerId,expectedRevision:String(revision),operation:crypto.randomUUID(),reason:'correction',price,taxTreatment:'',taxRatePercent:'',initialHostingMonths:'12',renewalPrice:'',renewalMonths:'',referencePrice,advertisedTotalTaxInclusive:'true'});
 const first=cmd(2);
 const publicCount=async()=> (await readerDB.prepare('SELECT COUNT(*) n FROM local_public_offer_journal').first()).n;
 assert.equal((await request('save',save(1),{},'GET')).status,405);
 assert.equal((await request('save',save(1),{origin:'https://example.test'})).status,403);
 local.TEST_OPERATOR_PRICING_HTTP_FIXTURE='off';assert.equal((await request('save',save(1))).status,404);local.TEST_OPERATOR_PRICING_HTTP_FIXTURE='enabled';
 const view=await browse();assert.equal(view.status,200);assert.match(await view.text(),/Pricing drafts/);
 const saved=await request('save',save(1));assert.equal(saved.status,201);assert.equal((await saved.json()).offer.revision,2);
 assert.equal(await publicCount(),0);assert.equal(writes,0);
 assert.equal((await request('select',first)).status,403);assert.equal((await request('dispatch',first)).status,403);
 // Provision only in disposable D1; a grant AFTER existing proof is not yet effective.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture',?)").bind(owner,Date.now()).run();
 assert.equal((await request('select',first)).status,403);
 const newWindow=await enrollmentStep(otp);await newWindow.waitForLogin();
 await auth('sign-out',{});jar.clear();assert.equal((await login()).data.twoFactorRedirect,true);
 const pending=await request('select',first);assert.equal(pending.status,401);assert.deepEqual(await pending.json(),{error:'sign_in_required'});
 assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 assert.equal((await request('dispatch',first)).status,409); // no selection yet
 assert.equal((await request('select',{...first,sellingAmountPaisa:'1'})).status,400);
 const selection=await request('select',first);assert.equal(selection.status,200);assert.equal((await selection.json()).state,'selection-recorded');
 assert.equal(await publicCount(),0);assert.equal(writes,0);
 // Commit, lose the transport ACK, and deliberately make readback unavailable once.
 reads=0;fault='unknown-after';const unknown=await request('dispatch',first);assert.equal(unknown.status,503);assert.equal((await unknown.json()).error,'unavailable');
 assert.equal(await publicCount(),1);assert.equal(writes,1);
 fault='none';const observed=await request('dispatch',first);assert.equal(observed.status,200);assert.equal((await observed.json()).state,'recorded-current');assert.equal(writes,1);
 assert.equal((await reader.readCurrent(offerId)).sellingAmountPaisa,17239);
 const removal={action:'withdraw',offerId,privateRevision:'',expectedPublicVersion:'1',operationId:crypto.randomUUID()};
 assert.equal((await request('select',removal)).status,400);
 assert.equal((await request('dispatch',removal)).status,200);
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});
 assert.equal(await publicCount(),2);
 const second=cmd(2,2);assert.equal((await request('select',second)).status,200);
 fault='revoke';assert.equal((await request('dispatch',second)).status,403);assert.equal(writes,2);assert.equal(await publicCount(),2);
 assert.equal((await request('dispatch',removal)).status,403);
 await auth('sign-out',{});jar.clear();assert.equal((await request('dispatch',first)).status,401);
 t.diagnostic('Actual disposable Better Auth cookie/password/TOTP, distinct D1 and strict local-only HTTP adapter: Save no publish, separate fresh grant, selected revision, unknown ACK/readback no false success, explicit withdrawal and revoked-before-dispatch deny. Product native route/gates untouched.');
});
