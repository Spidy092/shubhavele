import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {createOperatorPricingHandler} from '../workers/application/operator-pricing.mjs';
import {handleNativePricing} from '../workers/operator-access/pricing/index.mjs';
const base='https://shubhavele.life',owner='fixture-owner',path='/admin/pricing/';
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
 if(/^\s*--/.test(line)||!line.trim())continue;
 buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
 if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false}
 }assert.equal(buf.trim(),'');
}
test('protected pricing UI routes use only server proof and native D1 scoped operations',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'ui',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','ui');for(const f of ['0001_operator_access.sql','0002_native_dashboard.sql','0003_private_pricing.sql'])await ddl(DB,'workers/operator-access/migrations/'+f);
 const start=Date.now()-20000;
 await DB.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(owner,start,start).run();
 for(const scope of ['pricing.read','pricing.edit'])await DB.prepare("INSERT INTO operator_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,scope,start).run();
 let who=owner,verified=true,proof={subject:owner,sessionId:'fixture-session',issuedAt:start+1000,expiresAt:start+250000},interrupt=false,fail=false,delay=0,seen=[];
 const handler=createOperatorPricingHandler(async()=>proof);const identity=async()=>({id:who,emailVerified:verified});
 const env={APP_ORIGIN:base,APP_ENV:'production',SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,
 OPERATOR_ACCESS:{fetch:async req=>{seen.push(await req.clone().json());if(delay)await new Promise(r=>setTimeout(r,delay));if(fail)return new Response('',{status:503});const r=await handleNativePricing(req,{DB,OPERATOR_NATIVE_PRICING_ENABLED:'true',OPERATOR_NATIVE_OWNER_ID:owner});if(interrupt)proof=null;return r}}};
 const call=(url=path,opts={},over={})=>handler(new Request(base+url,opts),{...env,...over},identity);
 const post=(patch={},operation=crypto.randomUUID())=>{const form=new URLSearchParams({offerId:'studio-pro',expectedRevision:'1',operation,reason:'owner-adjustment',price:'998.25',storageGB:'100.25',...patch});return call(path+'revise',{method:'POST',headers:{origin:base,'content-type':'application/x-www-form-urlencoded'},body:form})};
 await t.test('disabled, non-owner, unauthenticated and stale proof deny before binding',async()=>{
  assert.equal((await call(path,{}, {OPERATOR_PRICING_UI_ENABLED:'false'})).status,404);
  assert.equal((await call(path,{}, {OPERATOR_MFA_MODE:'access'})).status,404);
  who='fixture-customer';assert.equal((await call()).status,403);who=owner;
  verified=false;assert.equal((await call()).status,401);verified=true;
  const original=proof;proof=null;assert.match(await (await call()).text(),/fresh password/);proof=original;
  assert.equal(seen.length,0);
 });
 await t.test('origin, duplicate/unknown fields and provider bypass paths fail closed',async()=>{
   assert.equal((await call(path+'revise',{method:'POST',headers:{origin:'https://elsewhere.test'},body:'price=100'})).status,403);
   assert.equal((await call(path+'?offer=studio-pro&offer=studio-business')).status,400);
   assert.equal((await post({subject:'forged'})).status,400);
   assert.equal((await post({price:'1e2'})).status,400);
   assert.equal(await call(path+'activate'),null);
   assert.equal(seen.length,0);
 });
 await t.test('draft catalogue, edit, exact replay, stale conflict, network recovery and receipt invalidation',async()=>{
   const res=await call();assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
   assert.match(await res.text(),/No prices are published/);assert.deepEqual(Object.keys(seen.at(-1)),['subject','issuedAt','expiresAt','action']);
   const operation=crypto.randomUUID();let r=await post({},operation);assert.equal(r.status,200);assert.match(await r.text(),/Draft saved/);
   const sent=seen.at(-1);assert.equal(sent.subject,owner);assert.equal(sent.amountPaisa,99825);assert.equal(sent.storageBytes,100250000000);
   r=await post({},operation);assert.match(await r.text(),/already been saved/);
   assert.equal((await post()).status,409);
   fail=true;assert.equal((await call()).status,503);fail=false;
   const orig=proof;interrupt=true;assert.equal((await call()).status,403);interrupt=false;proof=orig;
   await DB.prepare("UPDATE operator_pricing_scopes SET revoked_at=? WHERE action='pricing.edit'").bind(Date.now()).run();
   assert.equal((await post({expectedRevision:'2'})).status,403);assert.equal((await call()).status,200);
   await DB.prepare("UPDATE operator_pricing_scopes SET revoked_at=NULL,granted_at=? WHERE action='pricing.edit'").bind(Date.now()+1).run();
   await new Promise(r=>setTimeout(r,20));proof={...proof,issuedAt:Date.now(),expiresAt:Date.now()+240000};
 });
 await t.test('Chromium 5 responsive viewports, keyboard edit and loading/saved flow',async()=>{
   const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});
   t.after(()=>browser.close());const browserPage=await browser.newPage();const errors=[],outside=[];
   browserPage.on('pageerror',e=>errors.push(e.message));
   await browserPage.route('**/*',async route=>{const req=route.request();const u=new URL(req.url());if(u.origin!==base){outside.push(req.url());return route.abort()}
    const browserHeaders=await req.allHeaders();const response=await handler(new Request(req.url(),{method:req.method(),headers:browserHeaders,body:req.postData()??undefined}),env,identity);
    if(!response)return route.fulfill({status:404,body:'Not found'});
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   });
   for(const width of [320,360,390,768,1440]){
    await browserPage.setViewportSize({width,height:900});await browserPage.goto(base+path);
    assert.equal(await browserPage.locator('h1').innerText(),'Pricing drafts');
    assert.equal(await browserPage.locator('.card').count(),12);
    assert.ok(await browserPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await browserPage.getByRole('link',{name:'Edit draft or see history →'}).nth(6).focus();
    await browserPage.goto(base+path+'?offer=studio-pro');
    assert.match(await browserPage.locator('h1').innerText(),/Studio Pro/);
    assert.ok(await browserPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   await browserPage.setViewportSize({width:320,height:850});
   await browserPage.getByRole('textbox',{name:'Price in ₹'}).fill('997.50');
   // Keep first keyboard submit on the page to inspect its progressive loading state without a navigation race.
   await browserPage.evaluate(()=>document.querySelector('form[data-pricing-edit]').addEventListener('submit',e=>e.preventDefault(),{once:true}));
   await browserPage.getByRole('button',{name:'Save as new draft'}).press('Enter');
   assert.match(await browserPage.getByRole('status').innerText(),/Saving private draft/);
   assert.equal(await browserPage.getByRole('button',{name:'Save as new draft'}).isDisabled(),true);
   await browserPage.evaluate(()=>dispatchEvent(new Event('pageshow')));
   await browserPage.getByRole('button',{name:'Save as new draft'}).press('Enter');
   assert.equal(await browserPage.locator('h1').innerText(),'Draft saved');
   assert.match(await browserPage.locator('main').innerText(),/version 3/);
   await browserPage.getByRole('link',{name:'Open saved draft and history'}).click();
   assert.equal(await browserPage.locator('.history article').count(),3);
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 });
});
