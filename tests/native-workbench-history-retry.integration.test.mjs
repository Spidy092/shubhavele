import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {chromium} from 'playwright';
import {createApp} from '../workers/application/index.mjs';

const ORIGIN='https://shubhavele.life', OWNER='fixture-history-operator';
const paths=[
 {root:'/admin/support/',query:'case',id:'fictional-support-ref',table:'native_support_case_events',read:'case.read',heading:'Case history'},
 {root:'/admin/template-reviews/',query:'candidate',id:'fictional-template-ref',table:'native_template_events',read:'template.read',heading:'Template review history'}
];
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=s+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
test('temporary native Admin history read failure offers only the exact separately authorized read retry',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','app');
 for(const p of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-support-case/0001.sql','optional-migrations/native-template-lifecycle/0001.sql'])await ddl(DB,'workers/application/'+p);
 const app=createApp(),env={DB,APP_ORIGIN:ORIGIN,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+crypto.randomUUID(),RESEND_API_KEY:'fixture-do-not-send',AUTH_FROM:'fixture@example.invalid',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:OWNER,OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'true',NATIVE_SUPPORT_CASE_ENABLED:'true',NATIVE_TEMPLATE_REVIEW_ENABLED:'true',OPERATOR_ACCESS:{fetch:async()=>{throw Error('unexpected external operator service call');}}};
 const password='Fictional temporary test password 9!',setup=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(OWNER,'fictional@example.invalid','Fictional account',Date.now(),Date.now()).run();
 await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),OWNER,'credential',OWNER,await hashPassword(password),Date.now(),Date.now()).run();
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(OWNER,await digest(setup),Date.now()+60000).run();
 await DB.prepare('INSERT INTO native_support_cases(id,category,target_ref,accountable_studio_ref,authority_ref,opened_ms) VALUES(?,?,?,?,?,?)').bind(paths[0].id,'orders','fixture-private-target',null,'fixture-private-authority',Date.now()).run();
 await DB.prepare('INSERT INTO native_template_candidates VALUES(?,?,?,?,?,?,?,?,?,?)').bind(paths[1].id,'naadu',1,1,1,'a'.repeat(40),'b'.repeat(64),'fixture-private-evidence','release',Date.now()).run();
 const jar=new Map(),cookie=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
 const send=(path,options={},e=env)=>app.fetch(new Request(ORIGIN+path,{method:options.method||'GET',headers:{cookie:cookie(),origin:ORIGIN,'sec-fetch-site':'same-origin','cf-connecting-ip':'192.0.2.77',...options.headers},body:options.body}),e);
 const auth=async(path,data)=>{
  const r=await send('/api/auth/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}
  return {status:r.status,data:await r.json()};
 };
 const login=()=>auth('sign-in/email',{email:'fictional@example.invalid',password});
 assert.equal((await login()).status,200);
 const en=await auth('two-factor/enable',{password,enrollmentKey:setup});assert.equal(en.status,200);
 const otp=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
 assert.equal((await auth('two-factor/verify-totp',{code:await otp.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
 const epoch=(await DB.prepare('SELECT epoch FROM operator_native_subject WHERE user_id=?').bind(OWNER).first()).epoch;
 for(const p of paths){
  const table=p.query==='case'?'native_support_case_grants':'native_template_candidate_grants',key=p.query==='case'?'case_id':'candidate_id';
  await DB.prepare('INSERT INTO '+table+'(id,'+key+',subject,action,epoch,granted_by,authority_ref,issued_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?,?)').bind(p.id+'-read',p.id,OWNER,p.read,epoch,'fixture-authority','fixture-grant',Date.now()-1000,Date.now()+240000).run();
 }
 await auth('sign-out',{});jar.clear();assert.equal((await login()).data.twoFactorRedirect,true);assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});
 t.after(()=>browser.close());const ctx=await browser.newContext();t.after(()=>ctx.close());const page=await ctx.newPage();
 let failure=null,blocked=0,unexpected=0,posts=0;
 const faultyDB=new Proxy(DB,{get(target,key){
  const original=Reflect.get(target,key,target);
  if(key!=='prepare')return typeof original==='function'?original.bind(target):original;
  return sql=>{
   const stmt=original.call(target,sql);
   if(!failure||!sql.includes('INSERT INTO '+failure.table)||!sql.includes('historyJson'))return stmt;
   return {bind(...args){const bound=stmt.bind(...args);if(!failure||args[0]!==failure.id||args[failure.query==='case'?2:6]!==failure.read)return bound;return {async first(){blocked++;failure=null;throw Error('fictional temporary history read failure before audit');}};}};
  };
 }});
 await ctx.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url());if(u.origin!==ORIGIN){unexpected++;return route.abort();}
  if(r.method()!=='GET')posts++;
  const response=await app.fetch(new Request(r.url(),{method:r.method(),headers:{...r.headers(),cookie:cookie(),'cf-connecting-ip':'192.0.2.77','sec-fetch-site':'same-origin',origin:ORIGIN},body:r.postData()??undefined}),{...env,DB:faultyDB});
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 });
 for(const p of paths)await t.test(p.query+' history read recovery',async()=>{
  await page.setViewportSize({width:390,height:900});
  const before=async()=>Number((await DB.prepare('SELECT COUNT(*) n FROM '+p.table).first()).n),initial=await before(),blockedBefore=blocked;
  const url=p.root+'history?'+p.query+'='+p.id;
  failure=p;
  const unavailable=await page.goto(ORIGIN+url);
  assert.equal(unavailable.status(),503);assert.equal(blocked,blockedBefore+1);assert.equal(await before(),initial);
  assert.equal(await page.getByRole('heading',{name:'Temporarily unavailable',exact:true}).count(),1);
  assert.doesNotMatch(await page.locator('main').innerText(),/fixture-private|Workflow step recorded|Recorded revision/);
  // Existing 503 must preserve exact user-supplied history URL and distinguish read failure from a write acknowledgement.
  const retry=page.getByRole('link',{name:'Retry requested history',exact:true});
  assert.equal(await retry.count(),1,'missing exact manually retryable history link');
  assert.equal(await retry.getAttribute('href'),url);
  assert.doesNotMatch(await page.locator('main').innerText(),/previous action may already have been recorded/);
  await retry.click();
  assert.equal(await page.getByRole('heading',{name:p.heading,exact:true}).count(),1);
  assert.equal(await before(),initial+1);
  assert.match(await page.locator('.badge').innerText(),/revision 0/);
  assert.doesNotMatch(await page.locator('main').innerText(),/fixture-private|workflow step recorded/i);
  const nope=await page.goto(ORIGIN+p.root+'history?'+p.query+'=unassigned-fictional-ref');
  assert.equal(nope.status(),403);
  assert.equal(await page.getByRole('link',{name:'Retry requested history',exact:true}).count(),0);
  assert.equal(await before(),initial+1);
 });
 assert.equal(posts,0);assert.equal(unexpected,0);
});
