import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hashPassword } from 'better-auth/crypto';
import { createOTP } from '@better-auth/utils/otp';
import { base32 } from '@better-auth/utils/base32';
import { chromium } from 'playwright';
import { handleAuth } from '../workers/application/auth.mjs';
import { createApp } from '../workers/application/index.mjs';
import { createOperatorAccessWorker } from '../workers/operator-access/index.mjs';
import { renderNativeAdminDashboard } from '../workers/application/admin-dashboard.mjs';
const ORIGIN='https://shubhavele.life', actor='fixture-dashboard-owner', visitor='fixture-dashboard-customer', unverified='fixture-unverified-user';
const pin=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
async function ddl(db,path){
 let buf='',trigger=false;
 for(const l of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=l.trim();if(!s||s.startsWith('--'))continue;buf+=l+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
const expected={customers:3,verifiedCustomers:2,invitations:3,privateMediaBytes:1235567,liveHostedSites:1,publicationRetries:2,paidOrders:1,commerceEvents:3};
test('native dashboard faithfully presents actual authorized aggregate records without actor data',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'dashboard',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB','OP_DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','dashboard'),opDb=await mf.getD1Database('OP_DB','dashboard');
 for(const name of (await fs.readdir('workers/application/migrations')).sort())await ddl(DB,'workers/application/migrations/'+name);
 for(const name of (await fs.readdir('workers/operator-access/migrations')).sort())await ddl(opDb,'workers/operator-access/migrations/'+name);
 await ddl(DB,'workers/application/optional-migrations/operator-native-totp/0001.sql');
 const env={DB,APP_ORIGIN:ORIGIN,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:actor,SUPER_ADMIN_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_PRICING_UI_ENABLED:'true',NATIVE_SUPPORT_CASE_ENABLED:'true',NATIVE_TEMPLATE_REVIEW_ENABLED:'true'};
 const operatorEnv={DB:opDb,OPERATOR_NATIVE_DASHBOARD_ENABLED:'true',OPERATOR_NATIVE_OWNER_ID:actor};
 const worker=createOperatorAccessWorker(),app=createApp(),adminEnv={...env,OPERATOR_ACCESS:{fetch:req=>worker.fetch(req,operatorEnv)}};
 const key=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-',''),pw=crypto.randomUUID()+'!A7',now=Date.now();
 for(const who of [actor,visitor,unverified]){
  await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind(who,who+'@example.test','Synthetic',who===unverified?0:1,now,now).run();
  await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),who,'credential',who,await hashPassword(pw),now,now).run();
 }
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(actor,await pin(key),Date.now()+120000).run();
 for(let i=0;i<3;i++){
  await DB.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,'naadu','{}',?,?)").bind('inv'+i,visitor,'pub'+i,now,now).run();
  await DB.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,1,'{}',?)").bind('rev'+i,'inv'+i,now).run();
  await DB.prepare("INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,1,?,?,?,?)").bind('inv'+i,'pub'+i,i===2?null:'rev'+i,i===2?'tombstone':'live',i===2?null:i===1?now-5000:now+1800000,now).run();
  await DB.prepare("INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,work_state,next_attempt_at,created_at) VALUES(?,1,?,?,'live',?,?,?)").bind('inv'+i,'job'+i,'rev'+i,i===2?'queued':'retry',now,now).run();
  await DB.prepare("INSERT INTO commerce_events(action,actor,reason,target,reference,terms,created_at) VALUES('draft',?,'fixture','fixture',?,'{}',?)").bind(actor,'fixture-ref'+i,now).run();
 }
 for(const [i,bytes] of [[0,1000000],[1,235567]]){
  await DB.prepare("INSERT INTO media(id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) VALUES(?,?,?,'image/jpeg',?,1,1,?,?)").bind('m'+i,'inv'+i,'private-key'+i,bytes,'a'.repeat(64),now).run();
  await DB.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,?,?,?,?)").bind('order'+i,'inv'+i,'rev'+i,'order-key'+i,i===0?'paid':'active',now,now+300000,i===0?now:null).run();
 }
 function session(){
  const jar=new Map();const headers=()=>({cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),origin:ORIGIN,'cf-connecting-ip':'192.0.2.57'});
  return {jar,headers,async auth(route,data){const res=await handleAuth(new Request(ORIGIN+'/api/auth/'+route,{method:data?'POST':'GET',headers:{...headers(),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined}),env);
   for(const item of res.headers.getSetCookie()){const pair=item.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}return {status:res.status,data:await res.json()};}};
 }
 const owner=session(),other=session(),empty=session();
 const open=(b,path='/admin/',overrides={},opts={})=>app.fetch(new Request(ORIGIN+path,{...opts,headers:{...b.headers(),accept:'text/html',...opts.headers}}),{...adminEnv,...overrides});
 const login=(b,who)=>b.auth('sign-in/email',{email:who+'@example.test',password:pw});
 assert.equal((await open(empty)).status,401);
 assert.equal((await login(other,visitor)).status,200);const denied=await open(other);assert.equal(denied.status,403);assert.doesNotMatch(await denied.text(),/Application accounts|1235567/);
 assert.equal((await login(owner,actor)).status,200);const before=await open(owner);assert.equal(before.status,403);assert.doesNotMatch(await before.text(),/Application accounts|1235567/);
 await opDb.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(actor,Date.now(),Date.now()).run();
 await opDb.prepare("INSERT INTO operator_native_dashboard_scopes(subject,granted_by,granted_at) VALUES(?,'fixture',?)").bind(actor,Date.now()).run();
 const en=await owner.auth('two-factor/enable',{password:pw,enrollmentKey:key});assert.equal(en.status,200);
 const otp=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
 assert.equal((await owner.auth('two-factor/verify-totp',{code:await otp.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
 await owner.auth('sign-out',{});owner.jar.clear();assert.equal((await login(owner,actor)).data.twoFactorRedirect,true);
 assert.equal((await owner.auth('two-factor/verify-totp',{code:await otp.totp(),trustDevice:false})).status,200);
 operatorEnv.OPERATOR_NATIVE_DASHBOARD_ENABLED='false';
 const noScope=await open(owner);assert.equal(noScope.status,403);assert.doesNotMatch(await noScope.text(),/Application accounts|1235567/);
 operatorEnv.OPERATOR_NATIVE_DASHBOARD_ENABLED='true';
 const answer=await open(owner,'/api/super-admin/summary');assert.equal(answer.status,200);assert.deepEqual(await answer.json(),expected);
 const doc=await open(owner);assert.equal(doc.status,200);const html=await doc.text();
 const head=await open(owner,'/admin/',{}, {method:'HEAD'});assert.equal(head.status,200);
 const screenshotDir=process.env.SHUBHAVELE_ADMIN_DASHBOARD_SCREENSHOTS;
 {
  assert.match(html,/Operational overview/);assert.match(html,/Read-only owner summary/);assert.match(html,/Application accounts/);assert.match(html,/Saved invitations/);assert.match(html,/Publication jobs in retry/);assert.doesNotMatch(html,/Customer accounts|Invitations created|Publication retries queued/);const disabledTools=await open(owner,'/admin/',{OPERATOR_PRICING_UI_ENABLED:'false',NATIVE_SUPPORT_CASE_ENABLED:'false',NATIVE_TEMPLATE_REVIEW_ENABLED:'false'});assert.equal(disabledTools.status,200);const disabledHtml=await disabledTools.text();assert.match(disabledHtml,/No additional operator tool is available/);assert.doesNotMatch(disabledHtml,/href="\/admin\/(pricing|support|template-reviews|tools)\//);assert.doesNotMatch(html,new RegExp(actor+'|'+visitor+'|private-key|fixture-ref'));
  assert.equal(await head.text(),'');assert.match(doc.headers.get('cache-control'),/no-store/);assert.match(doc.headers.get('content-security-policy'),/default-src 'none'/);
  const unavailable=await renderNativeAdminDashboard({customers:0,verifiedCustomers:NaN,privateMediaBytes:null,invitations:-1},{scopedTools:[{href:'https://example.test/private'}]}).text();
  assert.match(unavailable,/data-metric="customers">0</);assert.match(unavailable,/data-metric="verifiedCustomers" class="unavailable">Unavailable</);assert.match(unavailable,/data-metric="privateMediaBytes" class="unavailable">Unavailable</);assert.doesNotMatch(unavailable,/https:\/\/example.test\/private/);
  const failDb=new Proxy(DB,{get(target,k){if(k==='prepare')return sql=>{if(sql.includes('AS customers')&&sql.includes('AS privateMediaBytes'))throw Error('synthetic DB outage');return target.prepare(sql);};const value=Reflect.get(target,k);return typeof value==='function'?value.bind(target):value;}});
  const failed=await open(owner,'/admin/',{DB:failDb});assert.equal(failed.status,503);const failureHtml=await failed.text();assert.match(failureHtml,/Try again/);assert.doesNotMatch(failureHtml,/Application accounts|1235567/);
 }
 if(!process.env.SHUBHAVELE_TEST_CHROMIUM){t.diagnostic('Browser not executed: no local executable supplied.');return}
 const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});t.after(()=>browser.close());
 const ctx=await browser.newContext();t.after(()=>ctx.close());
 const brand=await fs.readFile('public/brand/brand-symbol.webp');let nonLocal=0;
 await ctx.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==ORIGIN){nonLocal++;return route.abort();}
  if(u.pathname==='/brand/brand-symbol.webp')return route.fulfill({contentType:'image/webp',body:brand});
  const res=await app.fetch(new Request(r.url(),{method:r.method(),headers:{...r.headers(),...owner.headers()},body:r.postData()||undefined}),adminEnv);
  return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});});
 const page=await ctx.newPage();
 const axe=process.env.SHUBHAVELE_HISTORY_AXE?await fs.readFile(process.env.SHUBHAVELE_HISTORY_AXE,'utf8'):null;
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});const nav=await page.goto(ORIGIN+'/admin/');assert.equal(nav.status(),200);
  {
   assert.equal(await page.locator('[data-metric="customers"]').textContent(),'3');assert.equal(await page.locator('[data-metric="verifiedCustomers"]').textContent(),'2');assert.equal(await page.locator('[data-metric="invitations"]').textContent(),'3');assert.equal(await page.locator('[data-metric="liveHostedSites"]').textContent(),'1');assert.equal(await page.locator('[data-metric="publicationRetries"]').textContent(),'2');assert.equal(await page.locator('[data-metric="paidOrders"]').textContent(),'1');assert.equal(await page.locator('[data-metric="commerceEvents"]').textContent(),'3');assert.equal(await page.locator('[data-metric="privateMediaBytes"]').textContent(),'1.24 MB');
   assert.match(await page.locator('main').innerText(),/unavailable in this summary, not zero/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal overflow at '+width);
   assert.equal(await page.locator('.button').evaluate(e=>e.getBoundingClientRect().height>=44),true);
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'#dashboard-main');await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'dashboard-main');
   if(axe){await page.evaluate(axe);const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));const violations=result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));console.log('Dashboard axe',width,JSON.stringify(violations));assert.deepEqual(violations,[]);}
   if(width===768){await page.evaluate(()=>document.documentElement.style.zoom='2');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'CSS 200% zoom reflow');await page.evaluate(()=>document.documentElement.style.zoom='');}
   await page.evaluate(()=>document.activeElement.blur());
  }
  if(screenshotDir){await fs.mkdir(screenshotDir,{recursive:true});await page.screenshot({path:screenshotDir+'/dashboard-'+width+'.png',fullPage:true});}
 }
 assert.equal(nonLocal,0);
 await opDb.prepare('UPDATE operator_native_dashboard_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),actor).run();
 const revoked=await open(owner);assert.equal(revoked.status,403);assert.doesNotMatch(await revoked.text(),/Application accounts|1235567/);
});
