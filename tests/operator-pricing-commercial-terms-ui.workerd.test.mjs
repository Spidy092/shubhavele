import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {chromium} from 'playwright';
import {renderOperatorPricingDetail,parseOperatorPricingForm,createOperatorPricingHandler} from '../workers/application/operator-pricing.mjs';
const owner='fixture-owner';
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
   if(/^\s*--/.test(line)||!line.trim())continue;
   buf+=line+'\n';
   if(/CREATE TRIGGER/i.test(line))trigger=true;
   if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false}
 }
 assert.equal(buf.trim(),'');
}
test('actual local private pricing form and native optional draft backend, never a mounted privileged route',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pricing',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','pricing');
 for(const filename of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql'])await ddl(DB,'workers/application/'+filename);
 const now=Date.now()-2000;
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(owner,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES('fixture-session',?,'fixture-cookie',?,?,?)").bind(new Date(now+300000).toISOString(),now,now,owner).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(owner).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(owner).run();
 const proof={subject:owner,sessionId:'fixture-session',issuedAt:Date.now()-1000,expiresAt:Date.now()+240_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES('fixture-session',?,1,?,?,?)").bind(owner,'f'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:owner};
 const call=(body={},override={},proofOverride={})=>executeNativePricing({...env,...override},{...proof,...proofOverride},{action:'catalogue',...body});
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const gate={APP_ENV:'development',AUTH_LOCAL_DEV:'true',OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true'};
 const count=async()=>Number((await DB.prepare('SELECT COUNT(*) n FROM operator_native_price_versions').first()).n),baseline=await count();
 const read=async(offerId,flags=gate)=>{
  const [catalogue,history]=await Promise.all([call({},flags),call({action:'history',offerId,beforeRevision:null},flags)]);
  assert.equal(catalogue.status,200);assert.equal(history.status,200);
  const c=await catalogue.json(),h=await history.json();
  assert.equal(c.termsDraftEnabled,h.termsDraftEnabled);assert.equal(c.canEditDrafts,h.canEditDrafts);
  return {o:c.offers.find(v=>v.id===offerId),history:h.offers,next:h.nextBeforeRevision,terms:c.termsDraftEnabled===true,canEdit:h.canEditDrafts};
 };
 const request=body=>new Request('https://fixture.invalid/local-form',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body});
 const parse=(body,terms)=>parseOperatorPricingForm(request(body),terms);
 const render=(d,latest=true)=>renderOperatorPricingDetail(d.o,d.history,d.next,latest,d.canEdit,d.terms);
 await ddl(DB,'workers/application/optional-migrations/native-pricing/0002_private_draft_terms.sql');
 await grant('pricing.read');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block'});t.after(()=>ctx.close());
 let page=null;const outside=[],errors=[];
 await ctx.route('**/*',route=>{outside.push(route.request().url());return route.abort()});
 // Each rendered response represents a new document. Reusing setContent on
 // the same document can retain top-level script declarations unlike navigation.
 // Keep all page errors and outside requests across the entire journey.
 const show=async(d,latest=true)=>{
  const response=render(d,latest);assert.equal(response.status,200);
  if(page)await page.close();
  page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.setContent(await response.text());
 };
 const field=k=>page.locator('[name="'+k+'"]'),save=()=>page.getByRole('button',{name:'Save as new draft'});
 const submit=async()=>{
  await page.evaluate(()=>{window.__fixtureForm=undefined;document.querySelector('form[data-pricing-edit]').addEventListener('submit',e=>{
    e.preventDefault();window.__fixtureForm=new URLSearchParams(new FormData(e.currentTarget)).toString();
  },{once:true});});
  await save().click();
  return page.evaluate(()=>window.__fixtureForm);
 };
 const target='standard-invitation',readOnly=await read(target);
 assert.equal(readOnly.canEdit,false);assert.equal(readOnly.terms,true);
 await show(readOnly);assert.equal(await save().count(),0);assert.match(await page.locator('main').innerText(),/Read-only pricing access/);
 assert.equal(await count(),baseline);
 await grant('pricing.edit');
 const initial=await read(target);assert.equal(initial.canEdit,true);assert.equal(initial.terms,true);
 const legacy=await read(target,{});assert.equal(legacy.terms,false);await show(legacy);
 assert.equal(await field('taxTreatment').count(),0);assert.equal(await field('initialHostingMonths').count(),0);
 assert.equal(await save().isVisible(),true);assert.match(await page.locator('main').innerText(),/draft settings are unavailable here/);
 const legacyEncoded=await submit();assert.equal((await parse(legacyEncoded,false)).offerId,target);assert.equal(await parse(legacyEncoded,true),null);
 const trial=await read('studio-trial');await show(trial);assert.equal(await field('taxTreatment').count(),0);assert.equal(await field('renewalPrice').count(),0);
 const nonhosted=await read('printable-invitation');await show(nonhosted);assert.equal(await field('taxTreatment').count(),1);assert.equal(await field('initialHostingMonths').count(),0);
 assert.equal(await count(),baseline);

 // A real browser renders the same exported form used by the existing handler;
 // form serialization is captured locally, then passed to its actual parser and
 // the genuine native D1 backend. No privileged route is mounted in this test.
 await show(initial);assert.equal(await field('taxRatePercent').inputValue(),'');assert.equal(await field('renewalPrice').inputValue(),'');
 assert.equal(await field('initialHostingMonths').inputValue(),'');
 await field('price').fill('123.45');await field('taxTreatment').selectOption('inclusive');
 await field('taxRatePercent').fill('0');await field('initialHostingMonths').selectOption('12');
 await field('renewalPrice').fill('0');await field('renewalMonths').fill('6');
 const encoded=await submit();assert.equal(typeof encoded,'string');const command=await parse(encoded,initial.terms);
 assert.equal(command.taxTreatment,'inclusive');assert.equal(command.taxRateBasisPoints,0);assert.equal(command.initialHostingMonths,12);
 assert.equal(command.renewalAmountPaisa,0);assert.equal(command.renewalMonths,6);assert.equal(command.amountPaisa,12345);
 assert.equal(await parse(encoded,false),null);
 for(const [key,value] of [['taxTreatment','invented'],['taxRatePercent','1.234'],['initialHostingMonths','13'],['renewalMonths',''],['renewalPrice','-1']]){
  const p=new URLSearchParams(encoded);p.set(key,value);assert.equal(await parse(p,initial.terms),null,key);
 }
 const missing=new URLSearchParams(encoded);missing.delete('taxTreatment');assert.equal(await parse(missing,initial.terms),null);
 const duplicated=new URLSearchParams(encoded);duplicated.append('taxRatePercent','0');assert.equal(await parse(duplicated,initial.terms),null);
 assert.equal(await count(),baseline);
 const saved=await call(command,gate);assert.equal(saved.status,201);const savedDto=(await saved.json()).offer;
 const current=await read(target);assert.deepEqual(current.o,savedDto);assert.deepEqual(current.history,[savedDto,initial.o]);
 await show(current);assert.equal(await field('taxRatePercent').inputValue(),'0');assert.equal(await field('renewalPrice').inputValue(),'0');
 assert.match(await page.locator('.history article').first().innerText(),/₹0\.00/);
 assert.match(await page.locator('.history article').last().innerText(),/Not set/);
 assert.equal(await count(),baseline+1);
 const stale=new URLSearchParams(encoded);stale.set('operation',crypto.randomUUID());
 assert.equal((await call(await parse(stale,initial.terms),gate)).status,409);assert.equal(await count(),baseline+1);
 await show(current,false);assert.equal(await save().count(),0);
 await show(current);await field('taxTreatment').selectOption('');await field('taxRatePercent').fill('');
 await field('initialHostingMonths').selectOption('');await field('renewalPrice').fill('');await field('renewalMonths').fill('');
 const cleared=await parse(await submit(),current.terms);
 for(const k of ['taxTreatment','taxRateBasisPoints','initialHostingMonths','renewalAmountPaisa','renewalMonths'])assert.equal(cleared[k],null);
 assert.equal((await call(cleared,gate)).status,201);
 const latest=await read(target);assert.deepEqual(latest.history.slice(1),[savedDto,initial.o]);
 assert.equal(await count(),baseline+2);assert.equal(latest.o.publicDisplay,false);assert.equal(latest.o.liveCheckout,false);
 const bad=render({...latest,o:{...latest.o,taxRateBasisPoints:-1}});assert.equal(bad.status,503);assert.doesNotMatch(await bad.text(),/Save as new draft/);
 await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE subject=? AND action='pricing.edit'").bind(Date.now(),owner).run();
 const revoked=await read(target);assert.equal(revoked.canEdit,false);await show(revoked);assert.equal(await save().count(),0);
 assert.equal((await call({...cleared,operation:crypto.randomUUID(),expectedRevision:3},gate)).status,403);assert.equal(await count(),baseline+2);
 // Existing production-only route deliberately rejects this development capability.
 let proofCalls=0;const handler=createOperatorPricingHandler(async()=>{proofCalls++;return proof;});
 const blocked=await handler(new Request('https://shubhavele.life/admin/pricing/',{headers:{'sec-fetch-site':'same-origin'}}),
  {...env,...gate,APP_ORIGIN:'https://shubhavele.life',SUPER_ADMIN_ENABLED:'true'},async()=>({id:owner,emailVerified:true}));
 assert.equal(blocked.status,404);assert.equal(proofCalls,0);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Actual existing pricing renderer/parser + native fictional D1 draft backend; no protected route-mounted terms, no provider or live settings.');
});
