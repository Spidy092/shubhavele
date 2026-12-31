import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {createOperatorPricingHandler,renderOperatorPricingDetail} from '../workers/application/operator-pricing.mjs';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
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
 const DB=await mf.getD1Database('DB','ui');for(const f of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql'])await ddl(DB,'workers/application/'+f);
 const start=Date.now()-20000;
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(owner,start,start).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES('fixture-session',?,'fixture-cookie',?,?,?)").bind(new Date(start+300000).toISOString(),start,start,owner).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(owner).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(owner).run();
 for(const scope of ['pricing.read','pricing.edit'])await DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,scope,start).run();
 let who=owner,verified=true,proof={subject:owner,sessionId:'fixture-session',issuedAt:start+1000,expiresAt:start+250000},interrupt=false,fail=false,revoking=false,seen=[];
 const saveProof=async()=>DB.prepare("INSERT OR REPLACE INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) SELECT 'fixture-session',user_id,epoch,?, ?, ? FROM operator_native_subject WHERE user_id=?").bind('f'.repeat(64),proof.issuedAt,proof.expiresAt,owner).run();await saveProof();
 const count=async table=>(await DB.prepare('SELECT COUNT(*) n FROM '+table).first()).n;
 const handler=createOperatorPricingHandler(async()=>proof);const identity=async()=>({id:who,emailVerified:verified});
 const env={APP_ORIGIN:base,APP_ENV:'production',SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,
 DB:{prepare:DB.prepare.bind(DB),batch:async statements=>{seen.push('batch');if(fail)throw new Error('fixture outage');if(revoking)await DB.prepare('DELETE FROM operator_native_proof WHERE session_id=?').bind('fixture-session').run();const r=await DB.batch(statements);if(interrupt)proof=null;return r}}};
 const call=(url=path,opts={},over={})=>handler(new Request(base+url,{...opts,headers:{'sec-fetch-site':'same-origin',...opts.headers}}),{...env,...over},identity);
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
   assert.match(await res.text(),/No prices are published/);assert.ok(seen.length>0);
   // Preserve the actual catalogue snapshot before the existing fictional write.
   const priorCatalogue=await executeNativePricing(env,proof,{action:'catalogue'});assert.equal(priorCatalogue.status,200);
   const older=(await priorCatalogue.json()).offers.find(o=>o.id==='studio-pro');assert.equal(older.revision,1);
   const operation=crypto.randomUUID();let r=await post({},operation);assert.equal(r.status,200);assert.match(await r.text(),/Draft saved/);
   const row=await DB.prepare("SELECT actor_subject,amount_paisa,storage_bytes FROM operator_native_price_versions WHERE offer_id='studio-pro' AND revision=2").first();assert.equal(row.actor_subject,owner);assert.equal(row.amount_paisa,99825);assert.equal(row.storage_bytes,100250000000);
   // The later native history read now proves a different current revision.
   // Reuse the existing committed fictional write; the following are reads.
   const nativeHistory=await executeNativePricing(env,proof,{action:'history',offerId:'studio-pro',beforeRevision:null});
   assert.equal(nativeHistory.status,200);
   const {offers:history,nextBeforeRevision}=await nativeHistory.json();assert.equal(history[0].revision,2);
   for(const canEdit of [false,true]){
    const mismatch=renderOperatorPricingDetail(older,history,nextBeforeRevision,true,canEdit);
    assert.equal(mismatch.status,503);const unavailable=await mismatch.text();
    assert.match(unavailable,/Pricing could not be confirmed/);assert.doesNotMatch(unavailable,/Save as new draft|Draft only · v1/);
    const consistent=renderOperatorPricingDetail(history[0],history,nextBeforeRevision,true,canEdit);assert.equal(consistent.status,200);
    const details=await consistent.text();assert.match(details,/Draft only · v2/);
    if(canEdit)assert.match(details,/Save as new draft/);else assert.doesNotMatch(details,/Save as new draft/);
    const olderPage=renderOperatorPricingDetail(history[0],history.slice(1),null,false,canEdit);assert.equal(olderPage.status,200);
    const historic=await olderPage.text();assert.match(historic,/You are viewing older history/);assert.doesNotMatch(historic,/Save as new draft/);
   }
   assert.equal(renderOperatorPricingDetail(history[0],[],null,true,false).status,503);
   r=await post({},operation);assert.match(await r.text(),/already been saved/);
   assert.equal((await post()).status,409);
   fail=true;assert.equal((await call()).status,503);fail=false;
   const orig=proof;interrupt=true;assert.equal((await call()).status,403);interrupt=false;proof=orig;
   await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE action='pricing.edit'").bind(Date.now()).run();
   assert.equal((await post({expectedRevision:'2'})).status,403);assert.equal((await call()).status,200);
   await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=NULL,granted_at=? WHERE action='pricing.edit'").bind(Date.now()+1).run();
   await new Promise(r=>setTimeout(r,20));proof={...proof,issuedAt:Date.now(),expiresAt:Date.now()+240000};await saveProof();
 });
 await t.test('cross-site, sibling origin and speculative GET add no audit or data; D1 write race after app precheck denies',async()=>{
   const audit=await count('operator_native_pricing_audit'), versions=await count('operator_native_price_versions');
   for(const headers of [{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'sec-fetch-site':'same-origin','sec-purpose':'prefetch'},{'sec-fetch-site':'same-origin',origin:'https://evil.example'},{'sec-fetch-site':''}]){
     assert.equal((await call(path,{headers})).status,403)
   }
   assert.equal(await count('operator_native_pricing_audit'),audit);
   revoking=true;assert.equal((await post({expectedRevision:'2'})).status,403);revoking=false;
   assert.equal(await count('operator_native_price_versions'),versions);
   assert.equal(await count('operator_native_pricing_audit'),audit);
   assert.equal((await call()).status,403);await saveProof();
   assert.equal((await call()).status,200);
 });
 await t.test('Chromium 5 responsive viewports, keyboard edit and loading/saved flow',async()=>{
   const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});
   t.after(()=>browser.close());const browserPage=await browser.newPage();const errors=[],outside=[];let browserPosts=0;
   browserPage.on('pageerror',e=>errors.push(e.message));
   await browserPage.route('**/*',async route=>{const req=route.request();const u=new URL(req.url());if(u.origin!==base){outside.push(req.url());return route.abort()}
    if(req.method()==='POST')browserPosts++;
    const browserHeaders=await req.allHeaders(); /* CDP interception omits fetch metadata; model same-origin navigation in this synthetic fixture. */ browserHeaders['sec-fetch-site']??='same-origin';const response=await handler(new Request(req.url(),{method:req.method(),headers:browserHeaders,body:req.postData()??undefined}),env,identity);
    if(!response)return route.fulfill({status:404,body:'Not found'});
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   });
   const assertSkip=async(expected)=>{
    await browserPage.keyboard.press('Tab');
    assert.equal(await browserPage.getByRole('link',{name:'Skip to main content'}).evaluate(el=>document.activeElement===el),true);
    await browserPage.keyboard.press('Enter');
    await browserPage.waitForURL(url=>url.hash==='#main');
    const afterEnter=await browserPage.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id}));
    await browserPage.keyboard.press('Tab');
    const next=await browserPage.evaluate(()=>({tag:document.activeElement.tagName,text:document.activeElement.textContent?.trim(),name:document.activeElement.getAttribute('name')}));
    console.log('Native pricing skip '+JSON.stringify({width:await browserPage.evaluate(()=>innerWidth),afterEnter,next,expected}));
    assert.deepEqual(afterEnter,{tag:'MAIN',id:'main'});
    assert.equal(next.tag,expected.tag);
    if(expected.text!==undefined)assert.equal(next.text,expected.text);
    if(expected.name!==undefined)assert.equal(next.name,expected.name);
   };
   for(const width of [320,360,390,768,1440]){
    await browserPage.setViewportSize({width,height:900});await browserPage.goto(base+path);
    assert.equal(await browserPage.locator('h1').innerText(),'Pricing drafts');
    assert.equal(await browserPage.locator('.card').count(),12);
    await assertSkip({tag:'A',text:'Edit draft or see history →'});
    assert.ok(await browserPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await browserPage.getByRole('link',{name:'Edit draft or see history →'}).nth(6).focus();
    await browserPage.goto(base+path+'?offer=studio-pro');
    assert.match(await browserPage.locator('h1').innerText(),/Studio Pro/);
    await assertSkip({tag:'INPUT',name:'price'});
    assert.ok(await browserPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   await browserPage.setViewportSize({width:320,height:850});
   const price=browserPage.locator('input[name="price"]'),storage=browserPage.locator('input[name="storageGB"]');
   const save=browserPage.getByRole('button',{name:'Save as new draft'});
   const assertNativeInvalid=async(field,bad,sibling,staged)=>{
    await sibling.fill(staged);await field.fill(bad);
    const before=browserPosts,editUrl=browserPage.url();
    await save.press('Enter');
    await browserPage.waitForFunction(()=>location.pathname.endsWith('/revise')||Boolean(document.activeElement?.matches('input:invalid')));
    const observed=await browserPage.evaluate(()=>({
      url:location.href,heading:document.querySelector('h1')?.textContent,
      focused:document.activeElement?.getAttribute('name'),
      invalid:document.activeElement?.validity?.patternMismatch===true,
      price:document.querySelector('input[name="price"]')?.value,
      storage:document.querySelector('input[name="storageGB"]')?.value
    }));
    console.log('Native pricing form syntax '+JSON.stringify({bad,staged,posts:browserPosts-before,observed}));
    assert.equal(browserPosts,before);
    assert.equal(observed.url,editUrl);
    assert.equal(observed.focused,await field.getAttribute('name'));
    assert.equal(observed.invalid,true);
    assert.equal(await field.inputValue(),bad);
    assert.equal(await sibling.inputValue(),staged);
    assert.equal(await save.isEnabled(),true);
   };
   await assertNativeInvalid(price,'1e2',storage,'100.25');
   await assertNativeInvalid(price,'997.123',storage,'100.25');
   await assertNativeInvalid(storage,'100.1234567890',price,'997.50');
   await storage.fill('100.25');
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
