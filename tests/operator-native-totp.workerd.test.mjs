import { enrollmentStep } from './fixtures/operator-enrollment-step.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hashPassword } from 'better-auth/crypto';
import { createOTP } from '@better-auth/utils/otp';
import { base32 } from '@better-auth/utils/base32';
import { consumeAuthLimit } from '../workers/application/auth-security.mjs';
import { handleAuth, resolveNativeOperatorAssurance } from '../workers/application/auth.mjs';
import { hasNativeOperatorProof, nativeBefore, nativeAfter } from '../workers/application/operator-native-assurance.mjs';
import { createApp } from '../workers/application/index.mjs';
import { createOperatorAccessWorker } from '../workers/operator-access/index.mjs';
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
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'native',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB','OP_DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','native');
 for(const name of (await fs.readdir('workers/application/migrations')).sort()) await ddl(DB,'workers/application/migrations/'+name);
 const opDb=await mf.getD1Database('OP_DB','native');
 for(const name of (await fs.readdir('workers/operator-access/migrations')).sort()) await ddl(opDb,'workers/operator-access/migrations/'+name);
 await ddl(DB,'workers/application/optional-migrations/operator-native-totp/0001.sql');
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:actor};
 const app=createApp(), opWorker=createOperatorAccessWorker();
 const operatorEnv={ DB:opDb,OPERATOR_NATIVE_DASHBOARD_ENABLED:'true',OPERATOR_NATIVE_OWNER_ID:actor };
 const adminEnv={...env,SUPER_ADMIN_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',
  APP_PRIMARY_HOST_TARGET:'apex-primary',OPERATOR_ACCESS:{fetch:req=>opWorker.fetch(req,operatorEnv)}};
 const admin=(b,path='/admin/',opts={},overrides={})=>app.fetch(new Request(base+path,{
   ...opts,headers:{cookie:[...b.jar].map(([k,v])=>k+'='+v).join('; '),accept:'text/html',origin:base,...opts.headers}}),{...adminEnv,...overrides});
 const cfg={password:true,secure:true,origin:base};
 const passwords={};const enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 for(const id of [actor,other]){
  const pw=crypto.randomUUID()+'!A7';passwords[id]=pw;
  await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(id,id+'@example.test','Fixture',Date.now(),Date.now()).run();
  await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),id,'credential',id,await hashPassword(pw),Date.now(),Date.now()).run();
 }
 await opDb.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(actor,Date.now(),Date.now()).run();
 await opDb.prepare("INSERT INTO operator_native_dashboard_scopes(subject,granted_by,granted_at) VALUES(?,'fixture',?)").bind(actor,Date.now()).run();
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(actor,await hash(enrollmentKey),Date.now()+60_000).run();
 function browser(){
  const jar=new Map();
  return {jar,async req(path,data,e=env,ip='192.0.2.55'){
   const hdr={cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),origin:base,'cf-connecting-ip':ip};
   if(data)hdr['content-type']='application/json';
   const res=await handleAuth(new Request(base+'/api/auth/'+path,{method:data?'POST':'GET',headers:hdr,body:data?JSON.stringify(data):undefined}),e);
   for(const item of res.headers.getSetCookie()){const pair=item.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}
   return {status:res.status,data:await res.json(),cacheControl:res.headers.get('cache-control')};
  }};
 }
 const login=(b,id)=>b.req('sign-in/email',{email:id+'@example.test',password:passwords[id]});
 let owner=browser();const visitor=browser();let authenticator,newSession,rotated,consumed;
 await t.test('native routes locked without explicit opt-in; customers cannot enroll',async()=>{
   assert.equal((await owner.req('two-factor/enable',{}, {...env,OPERATOR_TOTP_ENABLED:undefined})).status,404);
   assert.equal((await owner.req('operator-capabilities')).status,404);
   assert.equal((await owner.req('operator-capabilities',undefined,{...env,OPERATOR_TOTP_ENABLED:undefined})).status,404);
   assert.equal((await login(visitor,other)).status,200);
   assert.equal((await visitor.req('operator-capabilities')).status,404);
   assert.equal((await visitor.req('two-factor/enable',{password:passwords[other],enrollmentKey})).status,403);
   assert.equal((await count(DB,'twoFactor')),0);
 });
 await t.test('subject-specific single-use enrollment requires password and an independent enrollment key',async()=>{
   assert.equal((await login(owner,actor)).status,200);
   const cap=await owner.req('operator-capabilities');assert.equal(cap.status,200);assert.match(cap.cacheControl,/no-store/);
   assert.deepEqual(cap.data,{canEnroll:true,enrollmentPending:false,enrolled:false,hasFreshAssurance:false});
   assert.equal((await owner.req('two-factor/enable',{password:passwords[actor],enrollmentKey:'x'.repeat(48)})).status,403);
   const en=await owner.req('two-factor/enable',{password:passwords[actor],enrollmentKey});
   assert.equal(en.status,200);assert.ok(en.data.totpURI);assert.equal(en.data.backupCodes,undefined);
   assert.deepEqual((await owner.req('operator-capabilities')).data,{canEnroll:false,enrollmentPending:true,enrolled:false,hasFreshAssurance:false});
   authenticator=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
   assert.equal((await owner.req('two-factor/enable',{password:passwords[actor],enrollmentKey})).status,403);
   // Exhaust only the fixture's owner-scoped budget, then switch network identity.
   for(let i=0;i<5;i++)assert.equal((await consumeAuthLimit(DB,env.BETTER_AUTH_SECRET,'operator-native:confirm-enrollment:subject',actor,5)).allowed,true);
   for(const ip of ['192.0.2.60','198.51.100.70']){
     const throttled=await owner.req('two-factor/verify-totp',{code:await authenticator.totp()},env,ip);
     assert.equal(throttled.status,429);
   }
   assert.equal((await DB.prepare('SELECT verified FROM twoFactor WHERE userId=?').bind(actor).first()).verified,0);
   await DB.prepare('DELETE FROM auth_rate_windows').run(); // disposable fixture, reset the artificial exhaustion
   const enrollmentWindow=await enrollmentStep(authenticator);
   assert.equal((await owner.req('two-factor/verify-totp',{code:enrollmentWindow.code})).status,200);
   await enrollmentWindow.waitForLogin();
   assert.equal(await count(DB,'operator_native_proof'),0);
   assert.equal((await admin(owner)).status,403);
   assert.equal((await owner.req('two-factor/verify-totp',{code:await authenticator.totp()})).status,403);
 });
 await t.test('credential challenge cannot cross a provisioning epoch change between password check and response',async()=>{
   const route='sign-in/email',input={email:actor+'@example.test'},ctx=await nativeBefore({route,input,env,cfg});
   assert.ok(Number.isSafeInteger(ctx.credentialEpoch));
   await DB.prepare('UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=?').bind(actor).run();
   const response=Response.json({twoFactorRedirect:true},{headers:{'set-cookie':'__Secure-better-auth.two_factor=fixture-only; Secure; HttpOnly'}});
   await nativeAfter({route,input,env,ctx,response});
   assert.equal(await count(DB,'operator_native_challenge'),0);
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
   consumed=await authenticator.totp();
   const sameChallenge=browser();for(const [k,v] of owner.jar)sameChallenge.jar.set(k,v);
   const tabs=[owner,sameChallenge], competing=await Promise.all(tabs.map(b=>b.req('two-factor/verify-totp',{code:consumed,trustDevice:false})));
   assert.equal(competing.filter(r=>r.status===200).length,1);
   assert.equal(competing.filter(r=>r.status>=400&&r.status<500).length,1);
   const win=competing.findIndex(r=>r.status===200);owner=tabs[win];const done=competing[win];
   assert.equal(done.status,200);assert.equal(done.data.token,undefined);
   newSession=(await owner.req('get-session')).data;
   assert.deepEqual((await owner.req('operator-capabilities')).data,{canEnroll:false,enrollmentPending:false,enrolled:true,hasFreshAssurance:true});
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),true);
   const fromJar=(b,url=base+'/admin/')=>new Request(url,{headers:{cookie:[...b.jar].map(([k,v])=>k+'='+v).join('; ')}});
   const proof=await resolveNativeOperatorAssurance(fromJar(owner),env);
   assert.equal(proof.subject,actor);assert.equal(proof.sessionId,newSession.session.id);
   assert.equal(proof.expiresAt-proof.issuedAt,300000);
   assert.equal(await resolveNativeOperatorAssurance(fromJar(visitor),env),null);
   assert.equal(await resolveNativeOperatorAssurance(fromJar(owner,'https://other.example.test/admin/'),env),null);
   assert.equal(await resolveNativeOperatorAssurance(new Request(base+'/admin/'),env),null);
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
 await t.test('native owner dashboard is read-only, scope-bound, fresh and durably audited; no Access or enrollment bypass',async()=>{
   assert.equal((await admin(visitor)).status,403);
   assert.equal((await admin(browser(),'/api/super-admin/summary')).status,401);
   assert.equal((await admin(owner,'/admin/',{}, {OPERATOR_MFA_MODE:'access'})).status,403);
   assert.equal((await admin(owner,'/admin/',{}, {OPERATOR_MFA_MODE:'unknown'})).status,503);
   assert.equal((await admin(owner,'/admin/',{}, {REQUIRE_CLOUDFLARE_ACCESS:'true'})).status,503);
   const response=await admin(owner);assert.equal(response.status,200);
   assert.match(response.headers.get('cache-control'),/no-store/);
   const html=await response.text();assert.match(html,/Read-only owner summary/);
   assert.doesNotMatch(html,/href="\/admin\/(customers|audit)\//);
   assert.equal((await admin(owner,'/api/super-admin/summary')).status,200);
   assert.equal((await opDb.prepare("SELECT COUNT(*) AS n FROM operator_audit_log WHERE reason='native_owner_proof_verified'").first()).n,2);
   assert.equal(await count(opDb,'operator_grants'),0);
   for(const path of ['/admin/customers/','/admin/audit/','/api/super-admin/customers','/api/super-admin/audit','/api/team/studios','/activate/team/'])assert.equal((await admin(owner,path)).status,403);
   for(const path of ['/admin/mfa/verify','/admin/mfa/lock','/api/super-admin/operators/revoke','/api/team/studios'])assert.equal((await admin(owner,path,{method:'POST',body:'{}'})).status,403);
   // An existing private Access grant is not a substitute for a native scope. No caller-supplied code/identity/receipt is accepted.
   operatorEnv.OPERATOR_NATIVE_DASHBOARD_ENABLED='false';
   assert.equal((await admin(owner)).status,403);
   operatorEnv.OPERATOR_NATIVE_DASHBOARD_ENABLED='true';
   await opDb.prepare("CREATE TRIGGER simulated_audit_failure BEFORE INSERT ON operator_audit_log WHEN NEW.reason='native_owner_proof_verified' BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
   assert.equal((await admin(owner)).status,503);
   await opDb.prepare('DROP TRIGGER simulated_audit_failure').run();
   const proof=(await DB.prepare('SELECT issued_ms,expires_ms FROM operator_native_proof WHERE session_id=?').bind(newSession.session.id).first());
   await opDb.prepare('UPDATE operator_native_dashboard_scopes SET granted_at=? WHERE subject=?').bind(proof.issued_ms+1,actor).run();
   assert.equal((await admin(owner)).status,403);
   await opDb.prepare('UPDATE operator_native_dashboard_scopes SET granted_at=? WHERE subject=?').bind(proof.issued_ms,actor).run();
   await opDb.prepare('UPDATE operator_subjects SET active=0 WHERE subject=?').bind(actor).run();
   assert.equal((await admin(owner)).status,403);
   await opDb.prepare('UPDATE operator_subjects SET active=1 WHERE subject=?').bind(actor).run();
   assert.equal((await admin(owner)).status,403);
   assert.ok((await opDb.prepare('SELECT revoked_at FROM operator_native_dashboard_scopes WHERE subject=?').bind(actor).first()).revoked_at);
   assert.equal((await opWorker.fetch(new Request('https://public.example/authorize-native-dashboard',{method:'POST',body:JSON.stringify({subject:actor,issuedAt:proof.issued_ms,expiresAt:proof.expires_ms})}),operatorEnv)).status,404);
 });
 await t.test('unrelated sessions (including OAuth) and invalidated epochs cannot inherit assurance; deactivation and sign-out revoke',async()=>{
   const id=crypto.randomUUID();await DB.prepare('INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)').bind(id,Date.now()+30_000,crypto.randomUUID(),Date.now(),Date.now(),actor).run();
   rotated={...newSession,session:{...newSession.session,id}};
   assert.equal(await hasNativeOperatorProof(env,cfg,rotated),false);
   // Mutate only this fixture's DB: independently revoke on email and password changes while the login cookie is still valid.
   await DB.prepare('UPDATE user SET emailVerified=0 WHERE id=?').bind(actor).run();
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   assert.equal((await admin(owner,'/api/super-admin/summary')).status,401); // verified identity required
   await DB.prepare('UPDATE user SET emailVerified=1 WHERE id=?').bind(actor).run();
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   const otpEpoch=(await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(actor).first()).epoch;
   await DB.prepare('UPDATE user SET twoFactorEnabled=0 WHERE id=?').bind(actor).run();
   await DB.prepare('UPDATE user SET twoFactorEnabled=1 WHERE id=?').bind(actor).run();
   assert.equal((await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(actor).first()).epoch,otpEpoch+2);
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   const epoch=(await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(actor).first()).epoch;
   const future=Date.now()+180000;t.mock.method(Date,'now',()=>future); // advance a synthetic OTP window, no wait or real device
   owner=browser();assert.equal((await login(owner,actor)).data.twoFactorRedirect,true);
   assert.equal((await owner.req('two-factor/verify-totp',{code:await authenticator.totp()})).status,200);
   newSession=(await owner.req('get-session')).data;
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),true);
   await DB.prepare("UPDATE account SET password=? WHERE providerId='credential' AND userId=?").bind(await hashPassword(crypto.randomUUID()+'!Q'),actor).run();
   assert.equal((await owner.req('get-session')).data.user.id,actor);
   assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   assert.equal((await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(actor).first()).epoch,epoch+1);
   await DB.prepare('UPDATE operator_native_subject SET active=0 WHERE user_id=?').bind(actor).run();assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   await DB.prepare('UPDATE operator_native_subject SET active=1 WHERE user_id=?').bind(actor).run();assert.equal(await hasNativeOperatorProof(env,cfg,newSession),false);
   await owner.req('sign-out',{});assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM operator_native_proof WHERE session_id=?').bind(newSession.session.id).first()).n,0);
 });
});
