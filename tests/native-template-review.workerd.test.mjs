import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {handleAuth,resolveNativeOperatorAssurance} from '../workers/application/auth.mjs';
import {handleNativeTemplateReview,recordTemplateReview,recordTemplateReviewHistory} from '../workers/application/template-lifecycle-review.mjs';
import {readPinnedPaidDraft} from '../workers/application/pinned-revision.mjs';
import {currentTemplatePins} from '../workers/application/template-version.mjs';
import {emptyInvitation,normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';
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
test('template lifecycle requests with real native identity and pinned paid snapshots',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'case',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','case');
 for(const p of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-template-lifecycle/0001.sql','migrations/0002_invitations.sql','migrations/0003_payments.sql'])await ddl(DB,'workers/application/'+p);
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',
   BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',
   AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+crypto.randomUUID(),RESEND_API_KEY:'fixture-do-not-send',AUTH_FROM:'test@example.invalid',
   OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:actor,OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'true',NATIVE_TEMPLATE_REVIEW_ENABLED:'true'};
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
      return handleNativeTemplateReview(new Request(base+'/api/super-admin/template-reviews/'+caseId,{method:data?'POST':'GET',headers:{...headers(),...(data?{'content-type':'application/json'}:{}),...override},body:data?JSON.stringify(data):undefined}),e);
   }};
 };
 const login=(b,who)=>b.auth('sign-in/email',{email:who+'@example.invalid',password:pw});
 const owner=browser(),other=browser();assert.equal((await login(owner,actor)).status,200);assert.equal((await login(other,visitor)).status,200);
 const count=async()=>(await DB.prepare('SELECT COUNT(*) n FROM native_template_events').first()).n;
 const grant=async(candidateId,action,opts={})=>{
   const epoch=(await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(actor).first()).epoch;
   const now=Date.now();
   await DB.prepare('INSERT INTO native_template_candidate_grants(id,candidate_id,subject,action,epoch,granted_by,authority_ref,issued_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(opts.name??candidateId+'-'+action,candidateId,actor,action,epoch,'fictional-authority','grant-ref',opts.issued??now-1000,opts.expires??now+120000).run();
 };
 const specs=[['release-candidate','naadu',1,'release'],['retire-candidate','naadu',1,'retirement'],['unknown-preset','studio-private-preset',1,'release'],['unknown-version','naadu',99,'release'],['limited','woodland-birthday',1,'release']];
 for(const [cid,tid,v,intent] of specs){
  await DB.prepare('INSERT INTO native_template_candidates VALUES(?,?,?,?,?,?,?,?,?,?)').bind(cid,tid,v,1,1,'a'.repeat(40),'b'.repeat(64),'evidence-fixture',intent,Date.now()).run();
 }
 const act=(expectedRevision,decision)=>({expectedRevision,decision});
 const snapshot={...normalizeInvitation({...emptyInvitation('naadu'),title:'Synthetic paid celebration',eventDate:'2028-03-01'}),_versions:{template:1,schema:1,renderer:1}};
 const draft=JSON.stringify(snapshot),ms=Date.now();
 await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES('paid-fixture',?,'public-fixture','naadu',?,?,?)").bind(visitor,draft,ms,ms).run();
 await DB.prepare("INSERT INTO revisions VALUES('paid-revision','paid-fixture',1,?,?)").bind(draft,ms).run();
 await DB.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES('paid-order','paid-fixture','paid-revision',100,'INR','cashfree_sandbox','fixture-idempotency','paid',?,?,?)").bind(ms,ms+1000,ms).run();
 await DB.prepare("INSERT INTO entitlements VALUES('paid-fixture','paid-order',?)").bind(ms).run();
 const render=async()=>renderInvitationHtml(await readPinnedPaidDraft(env,{invitationId:'paid-fixture',revisionId:'paid-revision'}));
 const before=await render();
 await t.test('default-off, ordinary signed-in owner, Studio actor and arbitrary code cannot review',async()=>{
  assert.equal((await owner.req('release-candidate',null,{...env,NATIVE_TEMPLATE_REVIEW_ENABLED:'false'})).status,404);
  assert.equal((await owner.req('release-candidate')).status,403);assert.equal((await other.req('release-candidate')).status,403);
  assert.equal((await owner.req('release-candidate',{...act(0,'submit'),renderer:'code'})).status,400);
  assert.equal((await owner.req('release-candidate',act(0,'publish'))).status,400);
  assert.equal((await owner.req('release-candidate',act(0,{toString:null}))).status,400);
  assert.equal((await owner.req('release-candidate',act(0,'submit'),env,{origin:'https://elsewhere.invalid'})).status,403);
  assert.equal(await count(),0);
 });
 const en=await owner.auth('two-factor/enable',{password:pw,enrollmentKey});assert.equal(en.status,200);
 const otp=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
 assert.equal((await owner.auth('two-factor/verify-totp',{code:await otp.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
 for(const [cid,tid,v,intent] of specs){
  for(const action of ['template.read','template.review.request','template.review',intent==='release'?'template.release.request':'template.retirement.request']){
    if(cid==='limited'&&action!=='template.read')continue;
    await grant(cid,action);
  }
 }
 // Additional fixture candidates have exact assignment boundaries; no actual scope grants.
 for(const id of ['unassigned-history','write-only-history'])await DB.prepare('INSERT INTO native_template_candidates VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,'naadu',1,1,1,'a'.repeat(40),'b'.repeat(64),'private-evidence-fixture','release',Date.now()).run();
 await grant('write-only-history','template.review.request');
 // Intentionally grant the wrong-intent request to prove the state machine still denies it.
 await grant('release-candidate','template.retirement.request');
 await owner.auth('sign-out',{});owner.jar.clear();assert.equal((await login(owner,actor)).data.twoFactorRedirect,true);
 assert.equal((await owner.auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const proof=await resolveNativeOperatorAssurance(new Request(base+'/admin/',{headers:owner.headers()}),env);assert.equal(proof.subject,actor);
 await t.test('exact compiled pins and scope only, no Studio binding used whether disabled or enabled',async()=>{
  const studio={fetch(){assert.fail('Studio private service was consulted');}};
  for(const e of [env,{...env,STUDIO:studio}]){
   assert.equal((await owner.req('unknown-preset',null,e)).status,403);
   assert.equal((await owner.req('unknown-version',null,e)).status,403);
   assert.equal((await owner.req('limited',act(0,'submit'),e)).status,403);
   assert.equal((await owner.req('release-candidate',null,e,{'sec-fetch-site':'cross-site'})).status,403);
  }
  assert.equal(await count(),0);
 });
 await t.test('release and retirement only record reviewed requests; exact previously paid v1 renders unchanged',async()=>{
  assert.equal((await owner.req('release-candidate',act(0,'release'))).status,403);
  const pair=await Promise.all([owner.req('release-candidate',act(0,'submit')),owner.req('release-candidate',act(0,'submit'))]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,403]);
  assert.equal((await owner.req('release-candidate',act(1,'review'))).status,200);
  assert.equal((await owner.req('release-candidate',act(2,'retirement'))).status,403);
  const r=await owner.req('release-candidate',act(2,'release'));assert.equal(r.status,200);const data=await r.json();assert.equal(data.state,'release-requested');assert.equal(data.templateId,'naadu');assert.equal(data.templateVersion,1);assert.equal(data.sourceCommit,'a'.repeat(40));assert.equal(data.manifestSha256,'b'.repeat(64));assert.equal(data.revision,3);
  for(const [revision,decision] of [[0,'submit'],[1,'review'],[2,'retirement']])assert.equal((await owner.req('retire-candidate',act(revision,decision))).status,200);
  assert.equal((await(await owner.req('retire-candidate')).json()).state,'retirement-requested');
  assert.equal(await render(),before);
  assert.deepEqual(currentTemplatePins('naadu'),{template:1,schema:1,renderer:1});
  assert.equal(await count(),7);
  await assert.rejects(DB.prepare('UPDATE native_template_candidates SET template_version=2').run(),/immutable/);
  await assert.rejects(DB.prepare('DELETE FROM native_template_events').run(),/immutable/);
  const a=(await DB.prepare('SELECT actor_subject,authority_ref,effective_ms FROM native_template_events').all()).results;
  assert.ok(a.every(x=>x.actor_subject===actor&&x.authority_ref==='grant-ref'&&x.effective_ms>0));
 });
 await t.test('template history: exact grant/pins, ordered minimal projection, empty state and no release',async()=>{
  const meta={'sec-fetch-site':'same-origin'},prev=await count();
  for(const candidate of ['unknown-preset','unknown-version','unassigned-history','write-only-history','missing-history'])
    assert.equal((await owner.req(candidate+'/history',null,env,meta)).status,403);
  assert.equal((await other.req('release-candidate/history',null,env,meta)).status,403);
  assert.equal((await owner.req('release-candidate/history',null,{...env,NATIVE_TEMPLATE_REVIEW_ENABLED:'false'},meta)).status,404);
  assert.equal((await owner.req('release-candidate/history?candidate=retire-candidate',null,env,meta)).status,404);
  assert.equal((await owner.req('release-candidate/history',act(0,'submit'),env,meta)).status,405);
  for(const h of [{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'sec-fetch-site':''},{'sec-fetch-site':'same-origin','sec-purpose':'prefetch'},{'sec-fetch-site':'same-origin',origin:'https://other.invalid'}])
    assert.equal((await owner.req('release-candidate/history',null,env,h)).status,403);
  assert.equal(await count(),prev);
  const studio={fetch(){assert.fail('Private Studio service consulted for template history');}};
  const release=await owner.req('release-candidate/history',null,{...env,STUDIO:studio},meta);assert.equal(release.status,200);assert.match(release.headers.get('cache-control'),/no-store/);
  const data=await release.json();assert.deepEqual(Object.keys(data).sort(),['events','observedAt','revision','state']);assert.equal(data.revision,3);assert.equal(data.state,'release-requested');
  assert.deepEqual(data.events.map(({revision,from,to,reason})=>[revision,from,to,reason]),[[1,'draft','submitted','review_requested'],[2,'submitted','reviewed','review_recorded'],[3,'reviewed','release-requested','release_review_requested']]);
  for(const e of data.events){assert.deepEqual(Object.keys(e).sort(),['at','from','reason','revision','to']);assert.ok(e.at<=data.observedAt);}
  assert.doesNotMatch(JSON.stringify(data),/release-candidate|naadu|evidence-fixture|[ab]{40}|fixture-operator|grant-ref/);
  const retire=await owner.req('retire-candidate/history',null,env,meta);assert.equal(retire.status,200);const retireData=await retire.json();
  assert.equal(retireData.state,'retirement-requested');assert.equal(retireData.events[2].reason,'retirement_review_requested');
  const empty=await owner.req('limited/history',null,env,meta);assert.equal(empty.status,200);
  const emptyData=await empty.json();assert.equal(emptyData.revision,0);assert.equal(emptyData.state,'draft');assert.deepEqual(emptyData.events,[]);
  const e=(await DB.prepare("SELECT candidate_id,action,reason_code,previous_state,result_state,previous_revision,result_revision FROM native_template_events WHERE reason_code='review_history_viewed' ORDER BY candidate_id").all()).results;
  assert.deepEqual(e.map(x=>[x.candidate_id,x.action,x.reason_code,x.previous_state,x.result_state,x.previous_revision,x.result_revision]),[['limited','template.read','review_history_viewed','draft','draft',0,0],['release-candidate','template.read','review_history_viewed','release-requested','release-requested',3,3],['retire-candidate','template.read','review_history_viewed','retirement-requested','retirement-requested',3,3]]);
  assert.equal(await count(),prev+3);assert.equal(await render(),before);assert.deepEqual(currentTemplatePins('naadu'),{template:1,schema:1,renderer:1});
 });
 await t.test('grant expiry during DB execution, audit failure, revocation and session logout refuse changes',async()=>{
  const prev=await count(),now=Date.now(),expiry=now+100;
  await grant('limited','template.review.request',{name:'short-template-grant',issued:proof.issuedAt-1,expires:expiry});
  const delayed={prepare(sql){const prepared=DB.prepare(sql);return {bind(...args){const stmt=prepared.bind(...args);return {async first(){
    if(sql.startsWith('WITH '))while(Date.now()<=expiry+10)await new Promise(r=>setTimeout(r,10));return stmt.first();
  }};}}}};
  assert.equal(await recordTemplateReview(delayed,proof,'limited',act(0,'submit'),now),null);
  const hNow=Date.now(),hExpiry=hNow+100;
  await grant('unassigned-history','template.read',{name:'short-history-grant',issued:proof.issuedAt-1,expires:hExpiry});
  const slowHistory={prepare(sql){const prepared=DB.prepare(sql);return {bind(...args){const stmt=prepared.bind(...args);return {async first(){if(sql.startsWith('WITH '))while(Date.now()<=hExpiry+10)await new Promise(r=>setTimeout(r,10));return stmt.first();}};}}}};
  assert.equal(await recordTemplateReviewHistory(slowHistory,proof,'unassigned-history',hNow),null);assert.equal(await count(),prev);
  const stamp=Date.now()-50;
  await DB.prepare('UPDATE operator_native_proof SET expires_ms=? WHERE session_id=?').bind(stamp,proof.sessionId).run();
  assert.equal(await recordTemplateReviewHistory(DB,{...proof,expiresAt:stamp},'limited',stamp-1),null);
  await DB.prepare('UPDATE operator_native_proof SET expires_ms=? WHERE session_id=?').bind(proof.expiresAt,proof.sessionId).run();
  const session=(await DB.prepare('SELECT expiresAt FROM session WHERE id=?').bind(proof.sessionId).first()).expiresAt;
  await DB.prepare('UPDATE session SET expiresAt=? WHERE id=?').bind(stamp,proof.sessionId).run();
  assert.equal(await recordTemplateReviewHistory(DB,proof,'limited',stamp-1),null);
  await DB.prepare('UPDATE session SET expiresAt=? WHERE id=?').bind(session,proof.sessionId).run();
  await DB.prepare("CREATE TRIGGER fixture_template_fault BEFORE INSERT ON native_template_events BEGIN SELECT RAISE(ABORT,'fixture unavailable'); END").run();
  assert.equal((await owner.req('limited')).status,503);assert.equal((await owner.req('limited/history',null,env,{'sec-fetch-site':'same-origin'})).status,503);assert.equal(await count(),prev);
  await DB.prepare('DROP TRIGGER fixture_template_fault').run();
  await DB.prepare("UPDATE native_template_candidate_grants SET revoked_ms=? WHERE id='limited-template.read'").bind(Date.now()).run();
  assert.equal((await owner.req('limited')).status,403);assert.equal((await owner.req('limited/history',null,env,{'sec-fetch-site':'same-origin'})).status,403);
  await grant('limited','template.read',{name:'newer-read-grant',issued:proof.issuedAt+1,expires:proof.expiresAt});
  assert.equal((await owner.req('limited/history',null,env,{'sec-fetch-site':'same-origin'})).status,403);
  await owner.auth('sign-out',{});assert.equal(await recordTemplateReview(DB,proof,'retire-candidate',null),null);assert.equal(await recordTemplateReviewHistory(DB,proof,'retire-candidate'),null);
  assert.equal(await count(),prev);assert.equal(await render(),before);
 });
});
