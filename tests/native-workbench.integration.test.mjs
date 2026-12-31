import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {chromium} from 'playwright';
import {createApp} from '../workers/application/index.mjs';
const ORIGIN='https://shubhavele.life', owner='fixture-native-owner', visitor='fixture-visitor';
const app=createApp();
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=s+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
test('actual app native owner tools independently authorize audited same-D1 operations and usable responsive forms',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','app');
 for(const p of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-support-case/0001.sql','optional-migrations/native-template-lifecycle/0001.sql','optional-migrations/native-pricing/0001.sql'])await ddl(DB,'workers/application/'+p);
 let dashboardCalls=0;
 const env={DB,APP_ORIGIN:ORIGIN,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',
   BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',
   AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+crypto.randomUUID(),RESEND_API_KEY:'fixture-do-not-send',AUTH_FROM:'fixture@example.invalid',
   OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'true',
   NATIVE_SUPPORT_CASE_ENABLED:'true',NATIVE_TEMPLATE_REVIEW_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',
   OPERATOR_ACCESS:{fetch:async()=>{dashboardCalls++;return new Response(null,{status:403});}}};
 const password='Temporary fictional test password 9!',setup=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 for(const who of [owner,visitor]){
   await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(who,who+'@example.invalid','Fictional account',Date.now(),Date.now()).run();
   await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),who,'credential',who,await hashPassword(password),Date.now(),Date.now()).run();
 }
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(owner,await digest(setup),Date.now()+60000).run();
 const makeUser=()=>{
  const jar=new Map();
  const cookie=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
  const send=(path,opts={},e=env)=>app.fetch(new Request(ORIGIN+path,{method:opts.method||'GET',headers:{cookie:cookie(),origin:ORIGIN,'sec-fetch-site':'same-origin','cf-connecting-ip':'192.0.2.77',...opts.headers},body:opts.body}),e);
  const auth=async(path,data)=>{
   const r=await send('/api/auth/'+path,{method:data?'POST':'GET',headers:data?{'content-type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
   for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}
   return {status:r.status,data:await r.json()};
  };
  const post=(path,body,header={})=>send(path,{method:'POST',headers:{'content-type':'application/json',...header},body:JSON.stringify(body)});
  return {jar,cookie,send,auth,post};
 };
 const a=makeUser(),b=makeUser(),anon=makeUser();
 const login=(user,who)=>user.auth('sign-in/email',{email:who+'@example.invalid',password});
 assert.equal((await login(a,owner)).status,200);assert.equal((await login(b,visitor)).status,200);
 const count=async table=>(await DB.prepare('SELECT COUNT(*) n FROM '+table).first()).n;
 const stats=()=>Promise.all(['native_support_case_events','native_template_events','operator_native_pricing_audit'].map(count));
 const grant=async(kind,id,action,opts={})=>{
  const epoch=(await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(owner).first()).epoch;
  const table=kind==='support'?'native_support_case_grants':'native_template_candidate_grants',key=kind==='support'?'case_id':'candidate_id';
  await DB.prepare('INSERT INTO '+table+'(id,'+key+',subject,action,epoch,granted_by,authority_ref,issued_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind(id+'-'+action,id,owner,action,epoch,'fixture-grantor','fixture-authority',opts.issued??Date.now()-1000,Date.now()+240000).run();
 };
 const receiptFaults=['malformed','wrong-revision'].flatMap(fault=>[true,false].map(canRead=>({fault,canRead,suffix:fault+(canRead?'-read':'-write-only')})));
 for(const [id,cat,studio] of [['case-a','wrong-match','studio-fixture'],['case-read-only','orders',null],['case-unassigned','access',null],['case-write-only','orders',null],['case-recovery','orders',null],['case-recovery-write-only','orders',null],...receiptFaults.map(({suffix})=>['case-receipt-'+suffix,'orders',null])]){
  await DB.prepare('INSERT INTO native_support_cases(id,category,target_ref,accountable_studio_ref,authority_ref,opened_ms) VALUES(?,?,?,?,?,?)').bind(id,cat,'target-'+id,studio,'authority-ref',Date.now()).run();
 }
 for(const id of ['candidate-a','candidate-unassigned','candidate-write-only','candidate-release-history','candidate-recovery','candidate-recovery-write-only',...receiptFaults.map(({suffix})=>'candidate-receipt-'+suffix)])await DB.prepare('INSERT INTO native_template_candidates VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,'naadu',1,1,1,'a'.repeat(40),'b'.repeat(64),'fictional-evidence','release',Date.now()).run();
 for(const [candidateId,intent] of [['candidate-retirement-ui','retirement'],['candidate-rejected-ui','release']])
  await DB.prepare('INSERT INTO native_template_candidates VALUES(?,?,?,?,?,?,?,?,?,?)').bind(candidateId,'naadu',1,1,1,'a'.repeat(40),'b'.repeat(64),'fictional-evidence',intent,Date.now()).run();
 await t.test('disabled, signed out, password-only owner and ordinary visitor cannot open scoped tools',async()=>{
  for(const path of ['/admin/tools/','/admin/support/','/admin/support/history?case=case-a','/api/super-admin/support/cases/case-a/history','/admin/template-reviews/','/admin/template-reviews/history?candidate=candidate-a','/api/super-admin/template-reviews/candidate-a/history','/admin/pricing/']){
    assert.notEqual((await anon.send(path)).status,200);assert.notEqual((await b.send(path)).status,200);assert.notEqual((await a.send(path)).status,200);
  }
  assert.notEqual((await a.send('/admin/support/',{}, {...env,NATIVE_SUPPORT_CASE_ENABLED:'false'})).status,200);
  assert.deepEqual(await stats(),[0,0,0]);
 });
 const en=await a.auth('two-factor/enable',{password,enrollmentKey:setup});assert.equal(en.status,200);
 const otp=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
 assert.equal((await a.auth('two-factor/verify-totp',{code:await otp.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
 await grant('support','case-a','case.read');await grant('support','case-a','case.transition');await grant('support','case-read-only','case.read');await grant('support','case-recovery','case.read');await grant('support','case-recovery','case.transition');await grant('support','case-recovery-write-only','case.transition');
 await grant('template','candidate-a','template.read');await grant('template','candidate-a','template.review.request');for(const action of ['template.read','template.review.request','template.review','template.release.request'])await grant('template','candidate-release-history',action);await grant('template','candidate-write-only','template.review.request');await grant('support','case-write-only','case.transition');await grant('template','candidate-recovery','template.read');await grant('template','candidate-recovery','template.review.request');await grant('template','candidate-recovery-write-only','template.review.request');
 for(const {suffix,canRead} of receiptFaults){
  const caseId='case-receipt-'+suffix,candidateId='candidate-receipt-'+suffix;
  await grant('support',caseId,'case.transition');
  await grant('template',candidateId,'template.review.request');
  if(canRead){await grant('support',caseId,'case.read');await grant('template',candidateId,'template.read');}
 }
 // Only the existing per-candidate scopes from the separately verified
 // native template fixture. A retirement request is never retirement itself.
 for(const candidateId of ['candidate-retirement-ui','candidate-rejected-ui'])
  for(const action of ['template.read','template.review.request','template.review'])await grant('template',candidateId,action);
 await grant('template','candidate-retirement-ui','template.retirement.request');
  const supportFlows=[
   ['graph-direct','orders',null,[['review','review_started'],['closed','resolution_recorded']]],
   ['graph-referral','wrong-match','studio-fixture',[['review','review_started'],['escalated','studio_referral'],['closed','resolution_recorded']]],
   ['graph-technical','publishing',null,[['review','review_started'],['escalated','technical_escalation'],['closed','resolution_recorded']]]
  ];
  const templateFlows=[
   ['graph-release','release',[['submit','submitted'],['review','reviewed'],['release','release-requested']]],
   ['graph-retirement','retirement',[['submit','submitted'],['review','reviewed'],['retirement','retirement-requested']]],
   ['graph-rejected','release',[['submit','submitted'],['reject','rejected']]]
  ];
 for(const [id,category,studio] of supportFlows){
   await DB.prepare('INSERT INTO native_support_cases(id,category,target_ref,accountable_studio_ref,authority_ref,opened_ms) VALUES(?,?,?,?,?,?)').bind(id,category,'fixture-target',studio,'authority-ref',Date.now()).run();
   await grant('support',id,'case.read');await grant('support',id,'case.transition');
 }
 for(const [id,intent] of templateFlows){
   await DB.prepare('INSERT INTO native_template_candidates VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,'naadu',1,1,1,'a'.repeat(40),'b'.repeat(64),'fictional-evidence',intent,Date.now()).run();
   for(const action of ['template.read','template.review.request','template.review','template.'+intent+'.request'])await grant('template',id,action);
 }
 await DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.read','fictional-grantor',?)").bind(owner,Date.now()).run();
 await a.auth('sign-out',{});a.jar.clear();assert.equal((await login(a,owner)).data.twoFactorRedirect,true);assert.equal((await a.auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 await t.test('hub and selected scopes work without dashboard.read, no enumeration or implied edit/release permissions',async()=>{
  assert.equal((await a.send('/admin/')).status,403);assert.equal(dashboardCalls,1);
  const hub=await a.send('/admin/tools/');assert.equal(hub.status,200);const body=await hub.text();for(const p of ['/admin/pricing/','/admin/support/','/admin/template-reviews/'])assert.ok(body.includes(p));
  const before=await stats();
  const page=await a.send('/admin/support/');assert.equal(page.status,200);assert.doesNotMatch(await page.text(),/case-a|case-unassigned/);
  assert.equal((await a.send('/admin/support/?case=case-unassigned')).status,403);
  assert.equal((await a.send('/admin/template-reviews/?candidate=candidate-unassigned')).status,403);
  assert.equal((await a.send('/admin/support/?case=case-a',{}, {...env,NATIVE_SUPPORT_CASE_ENABLED:'false'})).status,404);
  assert.equal((await a.send('/admin/template-reviews/?candidate=candidate-a',{}, {...env,NATIVE_TEMPLATE_REVIEW_ENABLED:'false'})).status,404);
  assert.equal((await a.send('/admin/pricing/',{}, {...env,OPERATOR_PRICING_UI_ENABLED:'false'})).status,404);
  assert.deepEqual(await stats(),before);
  const s=await a.send('/admin/support/?case=case-read-only');assert.equal(s.status,200);assert.match(await s.text(),/target-case-read-only/);
  assert.equal((await a.post('/api/super-admin/support/cases/case-read-only',{expectedRevision:0,state:'review',reason:'review_started'})).status,403);
  const template=await a.send('/admin/template-reviews/?candidate=candidate-a');assert.equal(template.status,200);assert.match(await template.text(),/fictional-evidence/);
  assert.equal((await a.post('/api/super-admin/template-reviews/candidate-a',{expectedRevision:0,decision:'release'})).status,403);
  const price=await a.send('/admin/pricing/');assert.equal(price.status,200);assert.match(await price.text(),/Private draft catalogue/);
  assert.equal(dashboardCalls,1);
 });
 await t.test('write-only direct API returns a minimal receipt, never record metadata; pricing read scope does not edit',async()=>{
   const before=await stats(),casePath='/api/super-admin/support/cases/case-write-only',templatePath='/api/super-admin/template-reviews/candidate-write-only';
   assert.equal((await a.send(casePath)).status,403);assert.equal((await a.send(templatePath)).status,403);
   assert.equal((await a.send(casePath+'/history')).status,403);assert.equal((await a.send('/admin/support/history?case=case-write-only')).status,403);
   assert.equal((await a.send(templatePath+'/history')).status,403);assert.equal((await a.send('/admin/template-reviews/history?candidate=candidate-write-only')).status,403);
   const c=await a.post(casePath,{expectedRevision:0,state:'review',reason:'review_started'});assert.equal(c.status,200);assert.deepEqual(await c.json(),{recorded:true,revision:1});
   const q=await a.post(templatePath,{expectedRevision:0,decision:'submit'});assert.equal(q.status,200);assert.deepEqual(await q.json(),{recorded:true,revision:1});
   assert.equal((await a.send(casePath)).status,403);assert.equal((await a.send(casePath+'/history')).status,403);assert.equal((await a.send(templatePath)).status,403);assert.equal((await a.send(templatePath+'/history')).status,403);
   const form=new URLSearchParams({offerId:'printable-invitation',expectedRevision:'1',operation:crypto.randomUUID(),reason:'owner-adjustment',price:'200.00'});
   const price=await a.send('/admin/pricing/revise',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:String(form)});
   assert.equal(price.status,403);assert.deepEqual(await stats(),[before[0]+1,before[1]+1,before[2]]);
   // An existing write-only support grant can receive the same minimal
   // confirmed revision in the HTML form receipt, but still cannot read.
   const writeForm=revision=>a.send('/admin/support/record',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id:'case-write-only',expectedRevision:String(revision),state:'escalated',reason:'technical_escalation'}).toString()});
   const htmlReceipt=await writeForm(1);assert.equal(htmlReceipt.status,200);
   const receiptText=await htmlReceipt.text();assert.ok(receiptText.includes('Recorded revision 2. This receipt confirms the recorded workflow step, not the latest case status.'));
   assert.doesNotMatch(receiptText,/target-case-write-only|fixture-native-owner|fixture-authority|authority-ref|technical_escalation/);
   assert.equal((await a.send(casePath)).status,403);assert.equal((await a.send(casePath+'/history')).status,403);
   assert.deepEqual(await stats(),[before[0]+2,before[1]+1,before[2]]);
   const staleForm=await writeForm(1);assert.equal(staleForm.status,403);assert.doesNotMatch(await staleForm.text(),/Recorded revision/);
   assert.deepEqual(await stats(),[before[0]+2,before[1]+1,before[2]]);
 });

 await t.test('unconfirmed support transition keeps the exact submitted reference, never a success receipt or read grant',async()=>{
  const transitionCount=async id=>(await DB.prepare("SELECT COUNT(*) n FROM native_support_case_events WHERE case_id=? AND action='case.transition'").bind(id).first()).n;
  for(const [id,canRead] of [['case-recovery',true],['case-recovery-write-only',false]]){
   let lost=0;
   // Native D1 commits the exact selected fictional transition, then the
   // test loses only that response before the actual handler can render it.
   const faultyDB=new Proxy(DB,{get(target,key){
    const original=Reflect.get(target,key,target);
    if(key!=='prepare')return typeof original==='function'?original.bind(target):original;
    return sql=>{
     const stmt=original.call(target,sql);
     if(!sql.includes('INSERT INTO native_support_case_events'))return stmt;
     return {bind(...args){
      const bound=stmt.bind(...args);
      if(args[0]!==id||args[2]!=='case.transition')return bound;
      return {async first(){
       const recorded=await bound.first();assert.ok(recorded);lost++;
       throw Error('fictional committed receipt lost');
      }};
     }};
    };
   }});
   const opts={method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id,expectedRevision:'0',state:'review',reason:'review_started'}).toString()};
   assert.equal(await transitionCount(id),0);
   const result=await a.send('/admin/support/record',opts,{...env,DB:faultyDB});
   assert.equal(result.status,503);
   const markup=await result.text();
   assert.equal(lost,1);assert.equal(await transitionCount(id),1);
   assert.match(markup,new RegExp('href="/admin/support/\\?case='+id+'"'));
   assert.match(markup,/separate read permission required/);
   assert.doesNotMatch(markup,/Recorded revision|Workflow step recorded|target-|fixture-native-owner|authority-ref|review_started/);
   const reopened=await a.send('/admin/support/?case='+id);
   assert.equal(reopened.status,canRead?200:403);
   const reopenedHtml=await reopened.text();
   if(canRead)assert.match(reopenedHtml,/review · revision 1/);
   else assert.doesNotMatch(reopenedHtml,/target-|Recorded details/);
   const stale=await a.send('/admin/support/record',opts);
   assert.equal(stale.status,403);assert.doesNotMatch(await stale.text(),/Open latest assigned case|Recorded revision/);
   assert.equal(await transitionCount(id),1,'unconfirmed receipt and re-open never duplicate transition');
  }
 });
 await t.test('unconfirmed template review step keeps the exact submitted reference, never a success receipt or read grant',async()=>{
  const transitionCount=async id=>(await DB.prepare("SELECT COUNT(*) n FROM native_template_events WHERE candidate_id=? AND action='template.review.request'").bind(id).first()).n;
  for(const [id,canRead] of [['candidate-recovery',true],['candidate-recovery-write-only',false]]){
   let lost=0;
   // Native D1 commits the exact selected fictional transition, then the
   // test loses only that response before the actual handler can render it.
   const faultyDB=new Proxy(DB,{get(target,key){
    const original=Reflect.get(target,key,target);
    if(key!=='prepare')return typeof original==='function'?original.bind(target):original;
    return sql=>{
     const stmt=original.call(target,sql);
     if(!sql.includes('INSERT INTO native_template_events'))return stmt;
     return {bind(...args){
      const bound=stmt.bind(...args);
      if(args[0]!==id||args[6]!=='template.review.request')return bound;
      return {async first(){
       const recorded=await bound.first();assert.ok(recorded);lost++;
       throw Error('fictional committed receipt lost');
      }};
     }};
    };
   }});
   const opts={method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id,expectedRevision:'0',decision:'submit'}).toString()};
   assert.equal(await transitionCount(id),0);
   const result=await a.send('/admin/template-reviews/record',opts,{...env,DB:faultyDB});
   assert.equal(result.status,503);
   const markup=await result.text();
   assert.equal(lost,1);assert.equal(await transitionCount(id),1);
   assert.match(markup,new RegExp('href="/admin/template-reviews/\\?candidate='+id+'"'));
   assert.match(markup,/separate read permission required/);
   assert.doesNotMatch(markup,/Recorded revision|Workflow step recorded|fictional-evidence|fixture-native-owner|fixture-authority|review_requested/);
   const reopened=await a.send('/admin/template-reviews/?candidate='+id);
   assert.equal(reopened.status,canRead?200:403);
   const reopenedHtml=await reopened.text();
   if(canRead)assert.match(reopenedHtml,/submitted · revision 1/);
   else assert.doesNotMatch(reopenedHtml,/fictional-evidence|Recorded details/);
   const stale=await a.send('/admin/template-reviews/record',opts);
   assert.equal(stale.status,403);assert.doesNotMatch(await stale.text(),/Open latest assigned candidate|Recorded revision/);
   assert.equal(await transitionCount(id),1,'unconfirmed receipt and re-open never duplicate transition');
  }
 });
 for(const kind of ['support','template'])for(const {fault,canRead,suffix} of receiptFaults){
  await t.test(kind+' '+suffix+' committed but unusable HTML receipt retains exact safe recovery',async()=>{
   const support=kind==='support',id=(support?'case-receipt-':'candidate-receipt-')+suffix;
   const root=support?'/admin/support/':'/admin/template-reviews/',query=support?'case':'candidate';
   const table=support?'native_support_case_events':'native_template_events',ref=support?'case_id':'candidate_id';
   const action=support?'case.transition':'template.review.request';
   const transitionRows=async()=>(await DB.prepare('SELECT result_revision,result_state FROM '+table+' WHERE '+ref+'=? AND action=?').bind(id,action).all()).results;
   let corrupt=0;
   // Real native fixture commits the original transition; only the returned
   // projection is deliberately damaged, never actual ledger data.
   const faultyDB=new Proxy(DB,{get(target,key){
    const original=Reflect.get(target,key,target);
    if(key!=='prepare')return typeof original==='function'?original.bind(target):original;
    return sql=>{
     const stmt=original.call(target,sql);
     if(!sql.includes('INSERT INTO '+table))return stmt;
     return {bind(...args){
      const bound=stmt.bind(...args);
      if(args[0]!==id||args[support?2:6]!==action)return bound;
      return {async first(){
       const recorded=await bound.first();assert.equal(recorded.revision,1);corrupt++;
       return {...recorded,revision:fault==='malformed'?'unconfirmed':recorded.revision+1};
      }};
     }};
    };
   }});
   const opts={method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(support?{id,expectedRevision:'0',state:'review',reason:'review_started'}:{id,expectedRevision:'0',decision:'submit'}).toString()};
   assert.deepEqual(await transitionRows(),[]);
   const result=await a.send(root+'record',opts,{...env,DB:faultyDB});
   const markup=await result.text();
   const expectedRows=[{result_revision:1,result_state:support?'review':'submitted'}];
   assert.equal(corrupt,1);assert.deepEqual(await transitionRows(),expectedRows);
   const reopened=await a.send(root+'?'+query+'='+id);
   assert.equal(reopened.status,canRead?200:403);
   const reopenedHtml=await reopened.text();
   if(canRead)assert.match(reopenedHtml,new RegExp((support?'review':'submitted')+' · revision 1'));
   else assert.doesNotMatch(reopenedHtml,/target-|fictional-evidence|Recorded details/);
   const stale=await a.send(root+'record',opts);
   assert.equal(stale.status,403);assert.doesNotMatch(await stale.text(),/Open latest assigned|Recorded revision/);
   assert.deepEqual(await transitionRows(),expectedRows,'receipt corruption never duplicates the actual transition');
   console.log(kind,suffix,'actual committed revision1, independent read',reopened.status,'stale retry denied, UI result',result.status);
   assert.equal(result.status,503,'unusable acknowledgement must not confirm success');
   assert.ok(markup.includes('href="'+root+'?'+query+'='+id+'"'),'unconfirmed result must preserve exact submitted opaque reference');
   assert.match(markup,/separate read permission required/);
   assert.doesNotMatch(markup,/Recorded revision|Workflow step recorded|target-|fictional-evidence|fixture-native-owner|authority-ref|review_started|review_requested/);
  });
 }
 for(const kind of ['support','template'])for(const fault of ['read-503','malformed-read','impossible-state','impossible-revision',...(kind==='template'?['opposite-intent']:[])]){
  await t.test(kind+' '+fault+' current record retry retains the exact submitted reference without write or new grant',async()=>{
   const support=kind==='support',id=support?'case-read-only':'candidate-a',query=support?'case':'candidate';
   const root=support?'/admin/support/':'/admin/template-reviews/',url=root+'?'+query+'='+id;
   const table=support?'native_support_case_events':'native_template_events',ref=support?'case_id':'candidate_id',action=support?'case.read':'template.read';
   const transitionCount=async()=>(await DB.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+ref+'=? AND action<>?').bind(id,action).first()).n;
   const initial=await transitionCount();
   const before=await stats();let intercepted=0;
   // The existing native D1 audit read completes; only its response fails.
   const faultyDB=new Proxy(DB,{get(target,key){
    const original=Reflect.get(target,key,target);
    if(key!=='prepare')return typeof original==='function'?original.bind(target):original;
    return sql=>{
     const stmt=original.call(target,sql);
     if(!sql.includes('INSERT INTO '+table))return stmt;
     return {bind(...args){
      const bound=stmt.bind(...args);
      if(args[0]!==id||args[support?2:6]!==action)return bound;
      return {async first(){
       const observed=await bound.first();assert.equal(observed.id,id);intercepted++;
       if(fault==='read-503')throw Error('fictional unavailable read receipt');
       if(fault==='malformed-read')return {...observed,revision:'unconfirmed'};
       assert.equal(observed.revision,0);assert.equal(observed.state,support?'open':'draft');
       if(fault==='impossible-state')return {...observed,state:support?'review':'submitted'};
       if(fault==='impossible-revision')return {...observed,state:support?'closed':'reviewed',revision:1};
       if(fault==='opposite-intent')return {...observed,state:'retirement-requested',revision:3,intent:'release'};
       throw Error('unexpected fault');
      }};
     }};
    };
   }});
   const failed=await a.send(url,{}, {...env,DB:faultyDB});
   assert.equal(intercepted,1);
   const markup=await failed.text();
   console.log('Native current record '+JSON.stringify({kind,fault,status:failed.status,badge:markup.match(/<span class="badge">([^<]+)/)?.[1]??null,actions:markup.includes('method="post"'),retry:markup.includes('Retry requested record')}));
   assert.equal(failed.status,503);
   assert.doesNotMatch(markup,/Recorded details|Workflow step recorded|target-|fictional-evidence|fixture-native-owner|authority-ref|method="post"/i);
   const afterLoss=await stats();assert.deepEqual(afterLoss,[before[0]+(support?1:0),before[1]+(support?0:1),before[2]]);
   // Use the actual returned GET link, never resubmit a transition.
   const retry=markup.match(/href="([^"]+)">Retry requested record<\/a>/)?.[1];
   assert.equal(retry,url,'the failed read must retain only its exact previously submitted opaque reference');
   assert.match(markup,/Separate read permission is required/);
   const deniedRetry=await b.send(retry);assert.equal(deniedRetry.status,403);
   assert.doesNotMatch(await deniedRetry.text(),/Recorded details|target-|fictional-evidence/);
   assert.deepEqual(await stats(),afterLoss);
   const recovered=await a.send(retry);assert.equal(recovered.status,200);
   assert.match(await recovered.text(),support?/target-case-read-only/:/fictional-evidence/);
   assert.equal(await transitionCount(),initial,'retry cannot write a workflow transition');
   assert.deepEqual(await stats(),[afterLoss[0]+(support?1:0),afterLoss[1]+(support?0:1),afterLoss[2]]);
  });
 }
 await t.test('actual native current-record legacy and canonical transitions remain renderable',async()=>{
  for(const [id,category,studio,steps] of supportFlows){
   const api='/api/super-admin/support/cases/'+id,url='/admin/support/?case='+id;
   const check=async(state,revision)=>{
    const result=await a.send(url);assert.equal(result.status,200);
    const html=await result.text();assert.ok(html.includes('<span class="badge">'+state+' · revision '+revision+'</span>'));
    if(state==='closed')assert.doesNotMatch(html,/method="post"/);
   };
   await check('open',0);
   for(const [i,[state,reason]] of steps.entries()){
    const saved=await a.post(api,{expectedRevision:i,state,reason});assert.equal(saved.status,200);
    assert.deepEqual(await saved.json(),{recorded:true,revision:i+1});await check(state,i+1);
   }
  }
  for(const [id,intent,steps] of templateFlows){

   const api='/api/super-admin/template-reviews/'+id,url='/admin/template-reviews/?candidate='+id;
   const check=async(state,revision)=>{
    const result=await a.send(url);assert.equal(result.status,200);
    const html=await result.text();assert.ok(html.includes('<span class="badge">'+state+' · revision '+revision+'</span>'));
    if(['rejected','release-requested','retirement-requested'].includes(state))assert.doesNotMatch(html,/method="post"/);
   };
   await check('draft',0);
   for(const [i,[decision,state]] of steps.entries()){
    const saved=await a.post(api,{expectedRevision:i,decision});assert.equal(saved.status,200);
    assert.deepEqual(await saved.json(),{recorded:true,revision:i+1});await check(state,i+1);
   }
  }
 });
 await t.test('metadata and strict payload fences reject cross-site, sibling, missing, prefetch, arbitrary IDs and duplicate form keys before audit',async()=>{
  const before=await stats();
  for(const path of ['/admin/support/?case=case-a','/admin/support/history?case=case-a','/api/super-admin/support/cases/case-a/history','/api/super-admin/support/cases/case-a','/admin/template-reviews/?candidate=candidate-a','/admin/template-reviews/history?candidate=candidate-a','/api/super-admin/template-reviews/candidate-a/history','/api/super-admin/template-reviews/candidate-a','/admin/pricing/']){
   for(const h of [{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'sec-fetch-site':''},{'sec-purpose':'prefetch'}])
     assert.equal((await a.send(path,{headers:h})).status,403,path+' '+JSON.stringify(h));
  }
  assert.equal((await a.send('/admin/support/?case=case-a&case=case-read-only')).status,400);
  assert.equal((await a.send('/admin/support/?case=bad%40example.invalid')).status,400);
  assert.equal((await a.send('/admin/support/history')).status,400);assert.equal((await a.send('/admin/support/history?case=case-a&case=case-read-only')).status,400);
  assert.equal((await a.send('/admin/support/history?case=case-unassigned')).status,403);
  assert.equal((await a.send('/admin/template-reviews/history')).status,400);assert.equal((await a.send('/admin/template-reviews/history?candidate=candidate-a&candidate=candidate-write-only')).status,400);
  assert.equal((await a.send('/admin/template-reviews/history?candidate=candidate-unassigned')).status,403);
  assert.equal((await a.post('/api/super-admin/template-reviews/candidate-a/history',{expectedRevision:0,decision:'submit'})).status,405);
  assert.equal((await a.post('/api/super-admin/support/cases/case-a/history',{expectedRevision:0,state:'review',reason:'review_started'})).status,405);
  assert.equal((await a.send('/admin/support/record',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'id=case-a&id=case-read-only&expectedRevision=0&state=review&reason=review_started'})).status,400);
  assert.equal((await a.post('/api/super-admin/support/cases/case-a',{expectedRevision:0,state:'review',reason:'review_started',subject:owner})).status,400);
  assert.equal((await a.post('/api/super-admin/template-reviews/candidate-a',{expectedRevision:0,decision:'publish'})).status,400);
  assert.deepEqual(await stats(),before);
  assert.equal((await a.send('/admin/tools/',{}, {...env,REQUIRE_CLOUDFLARE_ACCESS:'true'})).status,503);
 });
 await t.test('browser navigates actual rendered workbench, support and template forms at five sizes; audit enforces action grants',async()=>{
  const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});
  t.after(()=>browser.close());const ctx=await browser.newContext();t.after(()=>ctx.close());
  let unexpected=0,errors=0;
  await ctx.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin!==ORIGIN){unexpected++;return route.abort();}
   const h={...r.headers(),cookie:a.cookie(),'cf-connecting-ip':'192.0.2.77','sec-fetch-site':'same-origin',origin:ORIGIN};
   // CDP-intercepted requests omit actual browser-generated metadata; explicit boundary cases above cover missing/cross/hostile.
   const res=await app.fetch(new Request(r.url(),{method:r.method(),headers:h,body:r.postData()??undefined}),env);
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
  });
  const p=await ctx.newPage();p.on('pageerror',()=>errors++);
  const axeSource=process.env.SHUBHAVELE_HISTORY_AXE?await fs.readFile(process.env.SHUBHAVELE_HISTORY_AXE,'utf8'):null;
  async function auditHistory(label){if(!axeSource)return;await p.evaluate(axeSource);const result=await p.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));const violations=result.violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>n.target)}));console.log('History axe',label,JSON.stringify(violations));assert.deepEqual(violations,[]);}
  const baseBefore=await stats();
  for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:900});
   await p.goto(ORIGIN+'/admin/tools/');
   assert.equal(await p.getByRole('heading',{name:'Operator tools',exact:true}).count(),1);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/hub-'+width+'.png',fullPage:true});
   if(width===320){await p.keyboard.press('Tab');assert.equal(await p.locator(':focus').textContent(),'Skip to operator tools');await p.keyboard.press('Enter');assert.equal(new URL(p.url()).hash,'#main');}
   await p.getByRole('link',{name:'Open support cases →'}).click();
   await p.getByRole('textbox',{name:'Case reference'}).fill('case-a');await p.getByRole('button',{name:'Open assigned record'}).click();
   assert.equal(await p.getByRole('heading',{name:'Support case',exact:true}).count(),1);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/support-'+width+'.png',fullPage:true});
   await p.getByRole('link',{name:'Review case history →'}).click();
   assert.equal(await p.getByRole('heading',{name:'Case history',exact:true}).count(),1);
   assert.equal(await p.getByRole('heading',{name:'No workflow steps recorded yet',exact:true}).count(),1);
   assert.doesNotMatch(await p.locator('main').innerText(),/target-case-a|studio-fixture|authority-ref|fixture-owner/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.ok(await p.getByRole('link',{name:'Refresh history'}).evaluate(e=>e.getBoundingClientRect().height>=44));
   if(width===320){await p.keyboard.press('Tab');assert.equal(await p.locator(':focus').textContent(),'Skip to operator tools');await p.keyboard.press('Enter');assert.equal(new URL(p.url()).hash,'#main');}
   if([320,1440].includes(width))await auditHistory('history-empty-'+width);
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/history-empty-'+width+'.png',fullPage:true});
   await p.getByRole('link',{name:'Operator tools',exact:true}).click();await p.getByRole('link',{name:'Open template reviews →'}).click();
   await p.getByRole('textbox',{name:'Candidate reference'}).fill('candidate-a');await p.getByRole('button',{name:'Open assigned record'}).click();
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/template-'+width+'.png',fullPage:true});
   await p.getByRole('link',{name:'Review template history →'}).click();
   assert.equal(await p.getByRole('heading',{name:'Template review history',exact:true}).count(),1);
   assert.equal(await p.getByRole('heading',{name:'No review steps recorded yet',exact:true}).count(),1);
   assert.doesNotMatch(await p.locator('main').innerText(),/fictional-evidence|[ab]{40}|fixture-native-owner/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.ok(await p.getByRole('link',{name:'Refresh history'}).evaluate(e=>e.getBoundingClientRect().height>=44));
   if(width===320){await p.keyboard.press('Tab');assert.equal(await p.locator(':focus').textContent(),'Skip to operator tools');await p.keyboard.press('Enter');assert.equal(new URL(p.url()).hash,'#main');}
   if([320,1440].includes(width))await auditHistory('template-history-empty-'+width);
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/template-history-empty-'+width+'.png',fullPage:true});
  }
  assert.deepEqual(await stats(),[baseBefore[0]+10,baseBefore[1]+10,baseBefore[2]]);
  await p.getByRole('link',{name:'Open current candidate'}).click();
  await p.getByRole('button',{name:'Request review',exact:true}).click();
  assert.equal(await p.getByRole('heading',{name:'Workflow step recorded'}).count(),1);
  assert.equal(await p.getByText('Recorded revision 1. This receipt confirms the recorded review step, not the latest candidate status.',{exact:true}).count(),1);
  assert.doesNotMatch(await p.locator('main').innerText(),/fictional-evidence/);
  await p.getByRole('link',{name:'Open the latest record'}).click();
  assert.match(await p.locator('main').innerText(),/submitted · revision 1/);
  await p.getByRole('link',{name:'Review template history →'}).click();
  assert.equal(await p.getByRole('heading',{name:'Review requested',exact:true}).count(),1);
  assert.match(await p.locator('main').innerText(),/Draft → Submitted for review/);
  await p.getByRole('link',{name:'Open current candidate'}).click();
  const beforeDeniedReview=await stats();
  await p.getByRole('button',{name:'Record review complete'}).click();
  assert.equal(await p.getByRole('heading',{name:'Access not confirmed'}).count(),1);
  assert.doesNotMatch(await p.locator('main').innerText(),/Recorded revision|fixture-native-owner|fictional-evidence/);
  assert.deepEqual(await stats(),beforeDeniedReview);
  const releaseApi='/api/super-admin/template-reviews/candidate-release-history';
  for(const [expectedRevision,decision] of [[0,'submit'],[1,'review'],[2,'release']]){
   const result=await a.post(releaseApi,{expectedRevision,decision});assert.equal(result.status,200);assert.deepEqual(await result.json(),{recorded:true,revision:expectedRevision+1});
  }
  const beforeTemplateHistory=await stats();
  await p.goto(ORIGIN+'/admin/template-reviews/history?candidate=candidate-release-history');
  for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:900});
   assert.equal(await p.getByRole('heading',{name:'Template review history',exact:true}).count(),1);
   assert.match(await p.locator('.badge').textContent(),/Release review requested · revision 3/);
   assert.equal(await p.locator('.timeline li').count(),3);
   assert.match(await p.locator('main').innerText(),/No change to the live catalogue or pinned paid invitations is performed here/);
   assert.doesNotMatch(await p.locator('main').innerText(),/fictional-evidence|[ab]{40}|fixture-native-owner/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if([390,1440].includes(width))await auditHistory('template-history-recorded-'+width);
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/template-history-recorded-'+width+'.png',fullPage:true});
  }
  assert.deepEqual(await stats(),[beforeTemplateHistory[0],beforeTemplateHistory[1]+1,beforeTemplateHistory[2]]);
  await p.getByRole('link',{name:'Operator tools',exact:true}).click();await p.getByRole('link',{name:'Open support cases →'}).click();
  await p.getByRole('textbox',{name:'Case reference'}).fill('case-a');await p.getByRole('button',{name:'Open assigned record'}).click();
  await p.getByRole('button',{name:'Record review started',exact:true}).click();assert.equal(await p.getByRole('heading',{name:'Workflow step recorded'}).count(),1);
  assert.equal(await p.getByText('Recorded revision 1. This receipt confirms the recorded workflow step, not the latest case status.',{exact:true}).count(),1);
  assert.doesNotMatch(await p.locator('main').innerText(),/target-case-a/);
  await p.getByRole('link',{name:'Open the latest record'}).click();assert.match(await p.locator('main').innerText(),/review · revision 1/);
  assert.equal(await p.getByRole('button',{name:'Record Studio referral',exact:true}).count(),1);
  assert.equal(await p.getByRole('button',{name:'Record confirmed resolution'}).count(),0);
  const beforeHistory=await stats();
  await p.getByRole('link',{name:'Review case history →'}).click();
  for(const width of [320,360,390,768,1440]){
   await p.setViewportSize({width,height:900});
   assert.equal(await p.getByRole('heading',{name:'Review started',exact:true}).count(),1);
   assert.match(await p.locator('main').innerText(),/Open → In review/);
   assert.doesNotMatch(await p.locator('main').innerText(),/target-case-a|studio-fixture|authority-ref|fixture-owner/);
   assert.equal(await p.locator('.timeline li').count(),1);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if([390,1440].includes(width))await auditHistory('history-recorded-'+width);
   if(process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS)await p.screenshot({path:process.env.SHUBHAVELE_NATIVE_WORKBENCH_SCREENSHOTS+'/history-recorded-'+width+'.png',fullPage:true});
  }
  assert.deepEqual(await stats(),[beforeHistory[0]+1,beforeHistory[1],beforeHistory[2]]);
  // Finish the already scoped wrong-match case through its actual existing
  // browser forms. The direct native support fixture separately establishes
  // that review cannot skip the accountable Studio referral.
  const caseIdentity=async()=>DB.prepare('SELECT * FROM native_support_cases WHERE id=?').bind('case-a').first();
  const unrelatedSupport=async()=>(await DB.prepare('SELECT * FROM native_support_case_events WHERE case_id<>? ORDER BY id').bind('case-a').all()).results;
  const supportTransitions=async()=>(await DB.prepare("SELECT reason_code,previous_state,result_state,previous_revision,result_revision FROM native_support_case_events WHERE case_id=? AND action='case.transition' ORDER BY result_revision").bind('case-a').all()).results;
  const beforeSupportIdentity=await caseIdentity(),beforeUnrelatedSupport=await unrelatedSupport(),beforeSupportFlow=await stats();
  await p.setViewportSize({width:390,height:900});
  await p.getByRole('link',{name:'Open current case'}).click();
  assert.match(await p.locator('.badge').innerText(),/review · revision 1/);
  assert.equal(await p.getByRole('button',{name:'Record Studio referral',exact:true}).count(),1);
  assert.equal(await p.getByRole('button',{name:'Record confirmed resolution',exact:true}).count(),0);
  const beforeInvalidShortcut=await stats();
  const forbiddenShortcut=await a.send('/admin/support/record',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id:'case-a',expectedRevision:'1',state:'closed',reason:'resolution_recorded'}).toString()});
  assert.equal(forbiddenShortcut.status,403);
  assert.doesNotMatch(await forbiddenShortcut.text(),/Recorded revision|Workflow step recorded|target-case-a|studio-fixture/);
  assert.deepEqual(await stats(),beforeInvalidShortcut);
  async function recordSupportStep(label,revision){
   await p.getByRole('button',{name:label,exact:true}).click();
   assert.equal(await p.getByRole('heading',{name:'Workflow step recorded',exact:true}).count(),1);
   assert.equal(await p.getByText('Recorded revision '+revision+'. This receipt confirms the recorded workflow step, not the latest case status.',{exact:true}).count(),1);
   assert.doesNotMatch(await p.locator('main').innerText(),/target-case-a|studio-fixture|authority-ref|fixture-native-owner/);
   await p.getByRole('link',{name:'Open the latest record'}).click();
  }
  await recordSupportStep('Record Studio referral',2);
  assert.match(await p.locator('.badge').innerText(),/escalated · revision 2/);
  assert.equal(await p.getByRole('button',{name:'Record confirmed resolution',exact:true}).count(),1);
  await recordSupportStep('Record confirmed resolution',3);
  assert.match(await p.locator('.badge').innerText(),/closed · revision 3/);
  assert.equal(await p.getByText('There is no next workflow action for this recorded state.',{exact:true}).count(),1);
  assert.equal(await p.locator('main form button').count(),0);
  await p.getByRole('link',{name:'Review case history →'}).click();
  for(const width of [390,1440]){
   await p.setViewportSize({width,height:900});
   assert.equal(await p.getByRole('heading',{name:'Case history',exact:true}).count(),1);
   assert.match(await p.locator('.badge').innerText(),/Closed · revision 3/);
   assert.deepEqual(await p.locator('.timeline .change').allInnerTexts(),['Open → In review','In review → Escalated','Escalated → Closed']);
   assert.equal(await p.getByRole('heading',{name:'Studio referral recorded',exact:true}).count(),1);
   assert.equal(await p.getByRole('heading',{name:'Resolution recorded',exact:true}).count(),1);
   assert.match(await p.locator('main').innerText(),/No underlying remediation is performed here/);
   assert.doesNotMatch(await p.locator('main').innerText(),/target-case-a|studio-fixture|authority-ref|fixture-native-owner/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual((await supportTransitions()).map(x=>[x.reason_code,x.previous_state,x.result_state,x.previous_revision,x.result_revision]),[
   ['review_started','open','review',0,1],['studio_referral','review','escalated',1,2],['resolution_recorded','escalated','closed',2,3]]);
  assert.deepEqual(await caseIdentity(),beforeSupportIdentity,'recording workflow does not mutate case identity');
  assert.deepEqual(await unrelatedSupport(),beforeUnrelatedSupport,'no unrelated case changes');
  assert.deepEqual(await stats(),[beforeSupportFlow[0]+6,beforeSupportFlow[1],beforeSupportFlow[2]]);
  console.log('Mounted support referral and resolution RECORD only: forbidden shortcut denied, exactly two new transitions and four authorized reads, terminal 3-step history, no unrelated records changed.');
  // The direct native ledger fixture already proves the same immutable
  // retirement request policy. Here exercise its actual browser workflow,
  // plus the existing terminal rejection, using their exact scoped forms.
  const ids=['candidate-retirement-ui','candidate-rejected-ui'];
  const candidates=async()=>(await DB.prepare('SELECT * FROM native_template_candidates WHERE id IN (?,?) ORDER BY id').bind(...ids).all()).results;
  const unrelatedTemplates=async()=>(await DB.prepare('SELECT * FROM native_template_events WHERE candidate_id NOT IN (?,?) ORDER BY id').bind(...ids).all()).results;
  const beforeCandidates=await candidates(),beforeUnrelated=await unrelatedTemplates(),beforeOther=await stats();
  const transitions=async candidateId=>(await DB.prepare("SELECT action,reason_code,previous_state,result_state,previous_revision,result_revision FROM native_template_events WHERE candidate_id=? AND action<>'template.read' ORDER BY result_revision").bind(candidateId).all()).results;
  async function openCandidate(candidateId,width){
   await p.setViewportSize({width,height:900});
   await p.getByRole('link',{name:'Operator tools',exact:true}).click();
   await p.getByRole('link',{name:'Open template reviews →'}).click();
   await p.getByRole('textbox',{name:'Candidate reference'}).fill(candidateId);
   await p.getByRole('button',{name:'Open assigned record'}).click();
   assert.equal(await p.getByRole('heading',{name:'Template review',exact:true}).count(),1);
   assert.match(await p.locator('.badge').innerText(),/draft · revision 0/);
  }
  async function recordStep(label,revision){
   await p.getByRole('button',{name:label,exact:true}).click();
   assert.equal(await p.getByRole('heading',{name:'Workflow step recorded'}).count(),1);
   assert.equal(await p.getByText('Recorded revision '+revision+'. This receipt confirms the recorded review step, not the latest candidate status.',{exact:true}).count(),1);
   assert.doesNotMatch(await p.locator('main').innerText(),/fictional-evidence|[ab]{40}|fixture-native-owner/);
   await p.getByRole('link',{name:'Open the latest record'}).click();
  }
  async function assertTerminal(candidateId,state,historyHeading,historyStatus,expectedChanges,expectedTransitions){
   assert.match(await p.locator('.badge').innerText(),new RegExp(state+' · revision '+expectedTransitions.length));
   assert.equal(await p.getByText('There is no next workflow action for this recorded state.',{exact:true}).count(),1);
   assert.equal(await p.locator('main form button').count(),0);
   await p.getByRole('link',{name:'Review template history →'}).click();
   assert.equal(await p.getByRole('heading',{name:'Template review history',exact:true}).count(),1);
   assert.equal(await p.getByRole('heading',{name:historyHeading,exact:true}).count(),1);
   assert.match(await p.locator('.badge').innerText(),new RegExp(historyStatus+' · revision '+expectedTransitions.length));
   assert.deepEqual(await p.locator('.timeline .change').allInnerTexts(),expectedChanges);
   assert.doesNotMatch(await p.locator('main').innerText(),/fictional-evidence|[ab]{40}|fixture-native-owner/);
   assert.match(await p.locator('main').innerText(),/No change to the live catalogue or pinned paid invitations is performed here/);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const actual=await transitions(candidateId);
   assert.deepEqual(actual.map(x=>[x.action,x.reason_code,x.previous_state,x.result_state,x.previous_revision,x.result_revision]),expectedTransitions);
  }
  const submit=['template.review.request','review_requested','draft','submitted',0,1];
  await openCandidate(ids[0],390);
  await recordStep('Request review',1);
  await recordStep('Record review complete',2);
  assert.equal(await p.getByRole('button',{name:'Request retirement review',exact:true}).count(),1);
  assert.equal(await p.getByRole('button',{name:'Request release review',exact:true}).count(),0);
  await recordStep('Request retirement review',3);
  await assertTerminal(ids[0],'retirement-requested','Retirement review requested','Retirement review requested',
   ['Draft → Submitted for review','Submitted for review → Reviewed','Reviewed → Retirement review requested'],
   [submit,['template.review','review_recorded','submitted','reviewed',1,2],['template.retirement.request','retirement_review_requested','reviewed','retirement-requested',2,3]]);
  await openCandidate(ids[1],1440);
  await recordStep('Request review',1);
  await recordStep('Record changes required',2);
  await assertTerminal(ids[1],'rejected','Changes required','Changes required',
   ['Draft → Submitted for review','Submitted for review → Changes required'],
   [submit,['template.review','changes_required','submitted','rejected',1,2]]);
  assert.deepEqual(await candidates(),beforeCandidates,'candidate definitions, pins and intents stay immutable');
  assert.deepEqual(await unrelatedTemplates(),beforeUnrelated,'only these exact local candidate records receive events');
  const afterOther=await stats();
  assert.equal(afterOther[0],beforeOther[0]);assert.equal(afterOther[2],beforeOther[2]);
  console.log('Actual mounted template retirement REQUEST at 390 and terminal rejection at 1440: exact 3+2 recorded review workflow steps, immutable candidates, no release/retirement action or unrelated record changes.');
  assert.equal(unexpected,0);assert.equal(errors,0);
 });
 await t.test('signout invalidates all scoped access and no extra admin rights are minted',async()=>{
   await a.auth('sign-out',{});a.jar.clear();const baseline=await stats();
   for(const path of ['/admin/tools/','/admin/pricing/','/admin/support/?case=case-a','/admin/support/history?case=case-a','/api/super-admin/support/cases/case-a/history','/admin/template-reviews/?candidate=candidate-a','/admin/template-reviews/history?candidate=candidate-a','/api/super-admin/template-reviews/candidate-a/history'])assert.notEqual((await a.send(path)).status,200);
   assert.deepEqual(await stats(),baseline);
   assert.equal(dashboardCalls,1);
 });
});

