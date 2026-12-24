import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hashPassword } from 'better-auth/crypto';
import { createOTP } from '@better-auth/utils/otp';
import { base32 } from '@better-auth/utils/base32';
import { handleAuth } from '../workers/application/auth.mjs';
import { hasNativeOperatorProof } from '../workers/application/operator-native-assurance.mjs';
const base='https://shubhavele.life', actor='fixture-owner', other='fixture-customer';
async function ddl(db,path){
 const lines=(await fs.readFile(path,'utf8')).split(/\r?\n/);let buf='',tr=false;
 for(const l of lines){const s=l.trim();if(!s||s.startsWith('--'))continue;buf+=l+'\n';
   if(/^CREATE TRIGGER\b/i.test(s))tr=true;
   if(s.endsWith(';')&&(!tr||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';tr=false}}
 assert.equal(buf,'');
}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const count=async(db,table)=>(await db.prepare('SELECT COUNT(*) AS n FROM '+table).first()).n;
test('opt-in native TOTP assurance with the real password verifier, authenticator plugin and disposable D1',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'native',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','native');
 await ddl(DB,'workers/application/migrations/0001_auth.sql');await ddl(DB,'workers/application/optional-migrations/operator-native-totp/0001.sql');
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:actor};
 const cfg={password:true,secure:true,origin:base};
 const passwords={};const enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 for(const id of [actor,other]){
  const pw=crypto.randomUUID()+'!A7';passwords[id]=pw;
  await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(id,id+'@example.test','Fixture',Date.now(),Date.now()).run();
  await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),id,'credential',id,await hashPassword(pw),Date.now(),Date.now()).run();
 }
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(actor,await hash(enrollmentKey),Date.now()+60_000).run();
 function browser(){
  const jar=new Map();
  return {jar,async req(path,data,e=env){
   const hdr={cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),origin:base,'cf-connecting-ip':'192.0.2.55'};
   if(data)hdr['content-type']='application/json';
   const res=await handleAuth(new Request(base+'/api/auth/'+path,{method:data?'POST':'GET',headers:hdr,body:data?JSON.stringify(data):undefined}),e);
   for(const item of res.headers.getSetCookie()){const pair=item.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}
   return {status:res.status,data:await res.json()};
  }};
 }
 const login=(b,id)=>b.req('sign-in/email',{email:id+'@example.test',password:passwords[id]});
 const owner=browser(),visitor=browser();let authenticator,newSession,rotated,consumed;
 await t.test('native routes locked without explicit opt-in; customers cannot enroll',async()=>{
   assert.equal((await owner.req('two-factor/enable',{}, {...env,OPERATOR_TOTP_ENABLED:undefined})).status,404);
   assert.equal((await login(visitor,other)).status,200);
   assert.equal((await visitor.req('two-factor/enable',{password:passwords[other],enrollmentKey})).status,403);
   assert.equal((await count(DB,'twoFactor')),0);
 });
 await t.test('subject-specific single-use enrollment requires password and an independent enrollment key',async()=>{
   assert.equal((await login(owner,actor)).status,200);
   assert.equal((await owner.req('two-factor/enable',{password:passwords[actor],enrollmentKey:'x'.repeat(48)})).status,403);
   const en=await owner.req('two-factor/enable',{password:passwords[actor],enrollmentKey});
   assert.equal(en.status,200);assert.ok(en.data.totpURI);assert.equal(en.data.backupCodes,undefined);
   authenticator=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
   assert.equal((await owner.req('two-factor/enable',{password:passwords[actor],enrollmentKey})).status,403);
   assert.equal((await owner.req('two-factor/verify-totp',{code:await authenticator.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
   assert.equal(await count(DB,'operator_native_proof'),0);
   assert.equal((await owner.req('two-factor/verify-totp',{code:await authenticator.totp()})).status,403);
 });
 await t.test('only a fresh password challenge and valid TOTP issue a receipt for the resulting authenticated session',async()=>{
   await owner.req('sign-out',{});owner.jar.clear();
   const pr=await login(owner,actor);assert.equal(pr.data.twoFactorRedirect,true);
   assert.equal((await owner.req('get-session')).data,null);
   assert.equal(await count(DB,'operator_native_challenge'),1);
   assert.equal((await owner.req('two-factor/verify-totp',{code:await authenticator.totp(),trustDevice:true})).status,400);
   assert.equal((await owner.req('two-factor/verify-backup-code',{code:'fixture'})).status,404);
   const good=await authenticator.totp(),wrong=good==='123456'?'654321':'123456';
   assert.ok((await owner.req('two-factor/verify-totp',{code:wrong})).status>=400);
   assert.equal(await count(DB,'operator_native_proof'),0);
   consumed=await authenticator.totp();const done=await owner.req('two-factor/verify-totp',{code:consumed,trustDevice:false});
   assert.equal(done.status,200);assert.equal(done.data.token,undefined);
   newSession=(await owner.req('get-session')).data;
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),true);
   assert.equal(await count(DB,'operator_native_challenge'),0);
   assert.equal(await hasNativeOperatorProof(env,cfg,(await visitor.req('get-session')).data),false);
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession,Date.now()+301_000),false);
   const parallel=browser();assert.equal((await login(parallel,actor)).data.twoFactorRedirect,true);
   assert.equal((await parallel.req('two-factor/verify-totp',{code:consumed})).status,403);
   assert.equal(await count(DB,'operator_native_proof'),1);
   const first=browser(),second=browser();
   for(const b of [first,second])assert.equal((await login(b,actor)).data.twoFactorRedirect,true);
   const concurrentCode=await authenticator.hotp(Math.floor(Date.now()/30000)+1);
   const responses=await Promise.all([first,second].map(b=>b.req('two-factor/verify-totp',{code:concurrentCode})));
   assert.deepEqual(responses.map(r=>r.status).sort(),[200,403]);
   assert.equal(await count(DB,'operator_native_proof'),2);
   await [first,second][responses.findIndex(r=>r.status===200)].req('sign-out',{});
   assert.equal(await count(DB,'auth_email_outbox'),0);
 });
 await t.test('unrelated sessions (including OAuth) and invalidated epochs cannot inherit assurance; deactivation and sign-out revoke',async()=>{
   const id=crypto.randomUUID();await DB.prepare('INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)').bind(id,Date.now()+30_000,crypto.randomUUID(),Date.now(),Date.now(),actor).run();
   rotated={...newSession,session:{...newSession.session,id}};
   assert.equal(await hasNativeOperatorProof(env,cfg,rotated),false);
   await DB.prepare('UPDATE operator_native_subject SET active=0 WHERE user_id=?').bind(actor).run();assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   await DB.prepare('UPDATE operator_native_subject SET active=1 WHERE user_id=?').bind(actor).run();assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   await owner.req('sign-out',{});assert.equal(await count(DB,'operator_native_proof'),0);
 });
});
