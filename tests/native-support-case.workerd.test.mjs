import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {handleAuth,resolveNativeOperatorAssurance} from '../workers/application/auth.mjs';
import {handleNativeSupportCase,recordSupportCase,recordSupportCaseHistory} from '../workers/application/support-case.mjs';
const base='https://shubhavele.life',actor='fixture-operator',visitor='fixture-visitor';
async function ddl(db,path) {
 let buf='',trigger=false;
 for(const l of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
   const s=l.trim();if(!s||s.startsWith('--'))continue;buf+=l+'\n';
   if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
   if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
const digest=async(v)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
test('case-only rights with real native password/TOTP proof and atomic D1 event audit',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'case',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','case');
 for(const p of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-support-case/0001.sql'])await ddl(DB,'workers/application/'+p);
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',
   BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',
   AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+crypto.randomUUID(),RESEND_API_KEY:'fixture-do-not-send',AUTH_FROM:'test@example.invalid',
   OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:actor,OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'true',NATIVE_SUPPORT_CASE_ENABLED:'true'};
 const pw='Temporary test passphrase with no live use 9!', enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 for(const who of [actor,visitor]){
   await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(who,who+'@example.invalid','Fixture',Date.now(),Date.now()).run();
   await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),who,'credential',who,await hashPassword(pw),Date.now(),Date.now()).run();
 }
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(actor,await digest(enrollmentKey),Date.now()+60000).run();
 const browser=()=>{
   const jar=new Map();const headers=()=>({cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),origin:base,'cf-connecting-ip':'192.0.2.122'});
   return {jar,headers,async auth(route,data){
      const res=await handleAuth(new Request(base+'/api/auth/'+route,{method:data?'POST':'GET',headers:{...headers(),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined}),env);
      for(const sc of res.headers.getSetCookie()){const [pair]=sc.split(';');const i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}
      return {status:res.status,data:await res.json()};
   },req(caseId,data,e=env,override={}){
      return handleNativeSupportCase(new Request(base+'/api/super-admin/support/cases/'+caseId,{method:data?'POST':'GET',headers:{...headers(),...(data?{'content-type':'application/json'}:{}),...override},body:data?JSON.stringify(data):undefined}),e);
   }};
 };
 const login=(b,who)=>b.auth('sign-in/email',{email:who+'@example.invalid',password:pw});
 const owner=browser(),other=browser();assert.equal((await login(owner,actor)).status,200);assert.equal((await login(other,visitor)).status,200);
 const count=async()=>(await DB.prepare('SELECT COUNT(*) n FROM native_support_case_events').first()).n;
 const grant=async(caseId,action,opts={})=>{
   const epoch=(await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(actor).first()).epoch;
   const now=Date.now();
   await DB.prepare('INSERT INTO native_support_case_grants(id,case_id,subject,action,epoch,granted_by,authority_ref,issued_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind(opts.name??caseId+'-'+action,caseId,actor,action,opts.epoch??epoch,'fictional-authority','grant-reference',opts.issued??now-1000,opts.expires??now+60000).run();
 };
 for(const [cid,cat,studio] of [['case-a','wrong-match','studio-a'],['case-b','refund',null],['case-c','removal','studio-c'],['case-d','orders',null]]){
   await DB.prepare('INSERT INTO native_support_cases(id,category,target_ref,accountable_studio_ref,authority_ref,opened_ms) VALUES(?,?,?,?,?,?)').bind(cid,cat,'target-'+cid,studio,'authority-'+cid,Date.now()).run();
 }
 const change=(expectedRevision,state,reason)=>({expectedRevision,state,reason});
 await t.test('off, password-only, wrong actor and invalid input do not disclose or mutate case',async()=>{
   assert.equal((await owner.req('case-a')).status,403);
   assert.equal((await other.req('case-a')).status,403);
   assert.equal((await owner.req('case-a',null,env,{'sec-fetch-site':'cross-site'})).status,403);
   assert.equal((await owner.req('case-a',null,{...env,NATIVE_SUPPORT_CASE_ENABLED:'false'})).status,404);
   assert.equal((await owner.req('case-a',{...change(0,'review','review_started'),email:'private@example.invalid'})).status,400);
   assert.equal((await owner.req('case-a',change(0,'review','review_started'),env,{origin:'https://elsewhere.invalid'})).status,403);
   assert.equal(await count(),0);
 });
 // Enrol and complete a distinct password + TOTP challenge through the production auth entry point.
 const en=await owner.auth('two-factor/enable',{password:pw,enrollmentKey});assert.equal(en.status,200);
 const otp=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
 assert.equal((await owner.auth('two-factor/verify-totp',{code:await otp.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
 await grant('case-a','case.read');await grant('case-a','case.transition');
 await grant('case-b','case.read');await grant('case-c','case.transition',{expires:Date.now()-1,issued:Date.now()-5000});
 await owner.auth('sign-out',{});owner.jar.clear();assert.equal((await login(owner,actor)).data.twoFactorRedirect,true);
 assert.equal((await owner.auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const proof=await resolveNativeOperatorAssurance(new Request(base+'/admin/',{headers:owner.headers()}),env);assert.equal(proof.subject,actor);
 await t.test('scope grants are exact per action and per case; read is audited and limited',async()=>{
   assert.equal((await owner.req('case-c',change(0,'review','review_started'))).status,403);
   assert.equal((await owner.req('case-d')).status,403);
   assert.equal((await owner.req('case-b',change(0,'review','review_started'))).status,403);
   const r=await owner.req('case-a');assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
   const j=await r.json();assert.deepEqual(Object.keys(j).sort(),['accountableStudioRef','category','effectiveAt','id','revision','state','targetRef']);
   assert.equal(j.state,'open');assert.equal(j.revision,0);assert.equal(j.accountableStudioRef,'studio-a');assert.equal(await count(),1);
 });
 await t.test('one revision winner under race and wrong-match supports only accountable studio referral',async()=>{
   const a=change(0,'review','review_started');
   const pair=await Promise.all([owner.req('case-a',a),owner.req('case-a',a)]);
   assert.deepEqual(pair.map(r=>r.status).sort(),[200,403]);assert.equal(await count(),2);
   for(const invalid of [change(0,'escalated','studio_referral'),change(1,'closed','resolution_recorded'),change(1,'escalated','technical_escalation')])
      assert.equal((await owner.req('case-a',invalid)).status,403);
   const r=await owner.req('case-a',change(1,'escalated','studio_referral'));assert.equal(r.status,200);assert.equal((await r.json()).revision,2);
   assert.equal((await owner.req('case-a',change(2,'closed','resolution_recorded'))).status,200);
   assert.equal(await count(),4);
   const ev=(await DB.prepare('SELECT action,actor_subject,authority_ref,case_authority_ref,previous_state,result_state,reason_code,effective_ms FROM native_support_case_events ORDER BY effective_ms,result_revision').all()).results;
   assert.equal(ev.every(row=>row.actor_subject===actor&&row.authority_ref==='grant-reference'&&row.case_authority_ref==='authority-case-a'),true);
   assert.equal(ev.find(row=>row.reason_code==='studio_referral').result_state,'escalated');
   await assert.rejects(DB.prepare("UPDATE native_support_case_events SET reason_code='tampered'").run(),/immutable/);
   await assert.rejects(DB.prepare("DELETE FROM native_support_case_events").run(),/immutable/);
 });
 await t.test('case history is same-statement audited, ordered and minimal; empty, wrong case, metadata and mutation denied',async()=>{
   const meta={'sec-fetch-site':'same-origin'},before=await count();
   for(const wrong of ['case-c/history','case-d/history','nonexistent/history'])assert.equal((await owner.req(wrong,null,env,meta)).status,403);
   assert.equal((await other.req('case-a/history',null,env,meta)).status,403);
   assert.equal((await owner.req('case-a/history',null,{...env,NATIVE_SUPPORT_CASE_ENABLED:'false'},meta)).status,404);
   for(const h of [{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'sec-fetch-site':''},{'sec-fetch-site':'same-origin','sec-purpose':'prefetch'},{'sec-fetch-site':'same-origin',origin:'https://other.invalid'}])
      assert.equal((await owner.req('case-a/history',null,env,h)).status,403);
   assert.equal((await owner.req('case-a/history?case=case-b',null,env,meta)).status,404);
   assert.equal((await owner.req('case-a/history',change(0,'review','review_started'),env,meta)).status,405);
   assert.equal(await count(),before);
   const filled=await owner.req('case-a/history',null,env,meta);assert.equal(filled.status,200);assert.match(filled.headers.get('cache-control'),/no-store/);
   const data=await filled.json();assert.deepEqual(Object.keys(data).sort(),['events','observedAt','revision','state']);assert.equal(data.revision,3);assert.equal(data.state,'closed');
   assert.deepEqual(data.events.map(({revision,from,to,reason})=>[revision,from,to,reason]),[[1,'open','review','review_started'],[2,'review','escalated','studio_referral'],[3,'escalated','closed','resolution_recorded']]);
   for(const e of data.events){assert.deepEqual(Object.keys(e).sort(),['at','from','reason','revision','to']);assert.ok(e.at<=data.observedAt);}
   assert.doesNotMatch(JSON.stringify(data),/target-case|studio-a|authority-|fixture-operator|grant-reference/);
   const empty=await owner.req('case-b/history',null,env,meta);assert.equal(empty.status,200);
   const emptyData=await empty.json();assert.deepEqual(emptyData.events,[]);assert.equal(emptyData.revision,0);assert.equal(emptyData.state,'open');
   const events=(await DB.prepare("SELECT case_id,action,reason_code,previous_state,result_state,previous_revision,result_revision FROM native_support_case_events WHERE reason_code='case_history_viewed' ORDER BY case_id").all()).results;
   assert.deepEqual(events.map(e=>[e.case_id,e.action,e.reason_code,e.previous_state,e.result_state,e.previous_revision,e.result_revision]),[['case-a','case.read','case_history_viewed','closed','closed',3,3],['case-b','case.read','case_history_viewed','open','open',0,0]]);
   assert.equal(await count(),before+2);
 });
 await t.test('statement clock rejects delayed writes after grant, proof, or session expiry and audits actual execution time',async()=>{
   const before=await count(), start=Date.now(), expires=start+120;
   await grant('case-d','case.transition',{name:'short-grant',issued:proof.issuedAt-1,expires});
   // Capture the bind before the deadline but let the exact native statement execute after expiry.
   let dispatched=false;
   const delayed={prepare(sql){return {bind(...args){const stmt=DB.prepare(sql).bind(...args);dispatched=true;
      return {async first(){while(Date.now()<=expires+10)await new Promise(r=>setTimeout(r,10));return stmt.first();}};
   }}}};
   assert.equal(await recordSupportCase(delayed,proof,'case-d',change(0,'review','review_started'),start),null);
   assert.equal(dispatched,true);assert.equal(await count(),before);
   const startHistory=Date.now(),historyExpires=startHistory+120;
   await grant('case-d','case.read',{name:'history-short-grant',issued:proof.issuedAt-1,expires:historyExpires});
   const delayedHistory={prepare(sql){return {bind(...args){const stmt=DB.prepare(sql).bind(...args);return {async first(){while(Date.now()<=historyExpires+10)await new Promise(r=>setTimeout(r,10));return stmt.first();}};}}}};
   assert.equal(await recordSupportCaseHistory(delayedHistory,proof,'case-d',startHistory),null);assert.equal(await count(),before);
   // Set already-expired disposable records while simulating the captured dispatch clock.
   const stamp=Date.now()-50;
   await DB.prepare('UPDATE operator_native_proof SET expires_ms=? WHERE session_id=?').bind(stamp,proof.sessionId).run();
   assert.equal(await recordSupportCase(DB,{...proof,expiresAt:stamp},'case-b',null,stamp-1),null);
   assert.equal(await recordSupportCaseHistory(DB,{...proof,expiresAt:stamp},'case-b',stamp-1),null);
   await DB.prepare('UPDATE operator_native_proof SET expires_ms=? WHERE session_id=?').bind(proof.expiresAt,proof.sessionId).run();
   const session=(await DB.prepare('SELECT expiresAt FROM session WHERE id=?').bind(proof.sessionId).first()).expiresAt;
   await DB.prepare('UPDATE session SET expiresAt=? WHERE id=?').bind(stamp,proof.sessionId).run();
   assert.equal(await recordSupportCase(DB,proof,'case-b',null,stamp-1),null);
   assert.equal(await recordSupportCaseHistory(DB,proof,'case-b',stamp-1),null);
   await DB.prepare('UPDATE session SET expiresAt=? WHERE id=?').bind(session,proof.sessionId).run();
   assert.equal(await count(),before);
   // A delayed but still authorized read must be recorded at database execution time.
   const realStart=Date.now(),finishAfter=realStart+80;
   const slow={prepare(sql){return {bind(...args){const stmt=DB.prepare(sql).bind(...args);
      return {async first(){while(Date.now()<=finishAfter)await new Promise(r=>setTimeout(r,10));return stmt.first();}};
   }}}};
   const read=await recordSupportCase(slow,proof,'case-b',null,realStart);assert.ok(read);
   assert.ok(read.effectiveAt>=finishAfter,JSON.stringify(read));assert.equal(await count(),before+1);
   assert.equal((await owner.req('case-b',null,env,{'sec-fetch-site':'cross-site'})).status,403);
   assert.equal(await count(),before+1);
 });
 await t.test('revoked case grant, newer grant than proof, revoked session, and collapsed audit storage fail closed',async()=>{
   await DB.prepare("UPDATE native_support_case_grants SET revoked_ms=? WHERE id='case-a-case.read'").bind(Date.now()).run();
   assert.equal((await owner.req('case-a')).status,403);
   assert.equal((await owner.req('case-a/history',null,env,{'sec-fetch-site':'same-origin'})).status,403);
   await assert.rejects(DB.prepare("UPDATE native_support_case_grants SET revoked_ms=NULL WHERE id='case-a-case.read'").run(),/cannot be rewritten/);
   await grant('case-a','case.read',{name:'fresh-grant',issued:proof.issuedAt+1,expires:proof.expiresAt});
   assert.equal((await owner.req('case-a')).status,403);
   assert.equal((await owner.req('case-a/history',null,env,{'sec-fetch-site':'same-origin'})).status,403);
   assert.equal(await recordSupportCase(DB,{...proof,expiresAt:Date.now()-1},'case-b',null),null);
   assert.equal(await count(),7);
   await DB.prepare("CREATE TRIGGER fixture_audit_fault BEFORE INSERT ON native_support_case_events BEGIN SELECT RAISE(ABORT,'fixture unavailable'); END").run();
   assert.equal((await owner.req('case-b')).status,503);
   assert.equal((await owner.req('case-b/history',null,env,{'sec-fetch-site':'same-origin'})).status,503);
   assert.equal(await count(),7);
   await DB.prepare('DROP TRIGGER fixture_audit_fault').run();
   await owner.auth('sign-out',{});assert.equal(await recordSupportCase(DB,proof,'case-b',null),null);assert.equal(await recordSupportCaseHistory(DB,proof,'case-b'),null);
   assert.equal(await count(),7);
 });
});
