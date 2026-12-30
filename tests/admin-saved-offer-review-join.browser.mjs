import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {renderOperatorPricingDetail} from '../workers/application/operator-pricing.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {renderLocalPrivateOfferReview as render} from './fixtures/admin-saved-offer-review-join.mjs';

async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;
  buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}

test('native local selection joins current private pricing detail only, never historical or denied',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'localPricingReceipt',modules:true,compatibilityDate:'2026-12-10',
  script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-private-review'}}]}));
 t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','localPricingReceipt');
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 // Exact existing #525 disposable fictional authority setup, never a product grant.
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+120_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',
  OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:subject,
  OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const offerId='standard-invitation';
 const publish=(revision)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:0,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:28613,advertisedTotalTaxInclusive:true});
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();
 const selections=async()=>(await DB.prepare('SELECT COUNT(*) n FROM local_pricing_publish_intents').first()).n;
 const versions=async()=>(await DB.prepare('SELECT MAX(revision) n FROM operator_native_price_versions WHERE offer_id=?').bind(offerId).first()).n;
 const call=(command,overrides={})=>record({...env,...overrides},proof,command);
 const view=(viewRevision,selection,command,extra={})=>render({env,proof,offerId,viewRevision,selection,command,...extra});
 await grant('pricing.read');await grant('pricing.edit');
 const saved=await executeNativePricing(env,proof,save(1));assert.equal(saved.status,201);
 assert.equal((await saved.json()).offer.revision,2);assert.equal(await versions(),2);assert.equal(await selections(),0);
 const first=publish(2),denied=await call(first);
 assert.deepEqual(denied,{ok:false,error:'pricing_publish_scope_required'});assert.equal(await selections(),0);
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{}),args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const blocked=[];await page.route('**/*',route=>{blocked.push(route.request().url());return route.abort()});
 const renderPage=async(response,status=200)=>{
  assert.equal(response.status,status);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  const html=await response.text();await page.setContent(html);return html;
 };
 const receipt=()=>page.getByRole('region',{name:'Private offer revision review'});
 const saveButton=()=>page.getByRole('button',{name:'Save as new draft'});
 const assertAbsent=async()=>assert.equal(await receipt().count(),0);
 await renderPage(await view(2,denied,first));await assertAbsent();assert.equal(await saveButton().count(),1);
 // Separate Publish permission is a disposable fixture-only row, not a grant API.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 const selected=await call(first);assert.equal(selected.ok,true);assert.equal(selected.state,'selection-recorded');
 assert.deepEqual(selected.receipt,{offerId,privateRevision:2,expectedPublicVersion:0,operationId:first.operationId,replayed:false,
  terms:{currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true}});
 assert.equal(await selections(),1);assert.equal(await versions(),2);
 // Actual native current private history feeds the ordinary production detail
 // renderer. Compare only the two pre-existing per-render random strings.
 const nativeHistory=await executeNativePricing(env,proof,{action:'history',offerId,beforeRevision:null});
 assert.equal(nativeHistory.status,200);const current=await nativeHistory.json();
 const normalize=html=>html.replace(/nonce="[^"]+"/g,'nonce="[nonce]"').replace(/name="operation" value="[^"]+"/g,'name="operation" value="[operation]"');
 const ordinary=async(display,older=false)=>{
  const o=older?current.offers[1]:current.offers[0];
  const response=renderOperatorPricingDetail(o,current.offers,current.nextBeforeRevision,!older,current.canEditDrafts,true,true,display);
  assert.equal(response.status,200);return normalize(await response.text());
 };
 const normal=await ordinary(undefined);
 assert.doesNotMatch(normal,/Private offer revision review|Pricing review feedback/);
 assert.match(normal,/Save as new draft/);
 const verifiedDisplay={offerId:selected.receipt.offerId,privateRevision:selected.receipt.privateRevision,selectionRecorded:true,feedback:null};
 assert.match(await ordinary(verifiedDisplay),/Recorded selection: Draft revision 2/);
 const older=await ordinary(undefined,true);
 assert.doesNotMatch(older,/Private offer revision review|Pricing review feedback/);
 assert.equal(await ordinary(verifiedDisplay,true),older);
 let getterReads=0;const accessor={...verifiedDisplay};
 Object.defineProperty(accessor,'feedback',{get(){getterReads++;throw Error('Unexpected display getter')}});
 for(const malformed of [null,{},'fictional',Object.create(verifiedDisplay),{...verifiedDisplay,other:true},
  {...verifiedDisplay,[Symbol('extra')]:true},{...verifiedDisplay,offerId:'premium-invitation'},
  {...verifiedDisplay,privateRevision:3},{...verifiedDisplay,selectionRecorded:'true'},
  {...verifiedDisplay,feedback:'published'},accessor]){
  assert.equal(await ordinary(malformed),normal);
 }
 assert.equal(getterReads,0);
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});
  const html=await renderPage(await view(2,selected,first));assert.equal(await receipt().count(),1);
  assert.equal(await receipt().getByRole('heading',{name:'Private offer revision review'}).count(),1);
  assert.match(await receipt().innerText(),/Recorded selection: Draft revision 2/);
  assert.match(await receipt().innerText(),/does not confirm publication or availability to customers/);
  assert.equal(await receipt().getByRole('button').count(),0);assert.equal(await receipt().getByRole('link').count(),0);
  assert.equal(await saveButton().count(),1);assert.equal(await saveButton().isEnabled(),true);
  assert.equal(await page.getByRole('button',{name:/publish/i}).count(),0);
  assert.ok(!html.includes(first.operationId)&&!html.includes(sessionId)&&!html.includes(subject));
  assert.ok(await receipt().evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1}));
 }
 // Exact actual replay still records only one selection.
 const reselected=await call(first);assert.equal(reselected.receipt.replayed,true);assert.equal(await selections(),1);
 await renderPage(await view(2,reselected,first));assert.match(await receipt().innerText(),/Draft revision 2/);
 for(const command of [{...first,operationId:crypto.randomUUID()},{...first,expectedPublicVersion:1},{...first,offerId:'premium-invitation'},{...first,privateRevision:3}]){
  await renderPage(await view(2,reselected,command));await assertAbsent();
 }
 const unavailable=await call(first,{DB:null});assert.deepEqual(unavailable,{ok:false,error:'unavailable'});
 await renderPage(await view(2,unavailable,first));await assertAbsent();
 const saved2=await executeNativePricing(env,proof,save(2,18347));assert.equal(saved2.status,201);assert.equal(await versions(),3);
 // A successful historical selection replay cannot label either current or older detail as current.
 const historical=await call(first);assert.equal(historical.receipt.replayed,true);
 await renderPage(await view(3,historical,first));await assertAbsent();assert.equal(await saveButton().count(),1);
 await renderPage(await view(2,historical,first));await assertAbsent();assert.equal(await saveButton().count(),0);
 assert.match(await page.locator('main').innerText(),/You are viewing older history/);
 // With Edit revoked, separate authorized Publish selection remains locally recordable, no Save.
 await DB.prepare("UPDATE operator_native_pricing_scopes SET revoked_at=? WHERE subject=? AND action='pricing.edit'").bind(Date.now(),subject).run();
 const next=publish(3),selectedNext=await call(next);assert.equal(selectedNext.ok,true);
 await renderPage(await view(3,selectedNext,next));assert.match(await receipt().innerText(),/Recorded selection: Draft revision 3/);
 assert.equal(await saveButton().count(),0);assert.match(await page.locator('main').innerText(),/Read-only pricing access/);
 assert.equal((await executeNativePricing(env,proof,save(3))).status,403);assert.equal(await versions(),3);assert.equal(await selections(),2);
 await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),subject).run();
 const revoked=await call(next);assert.deepEqual(revoked,{ok:false,error:'pricing_publish_scope_required'});
 await renderPage(await view(3,revoked,next));await assertAbsent();assert.equal(await saveButton().count(),0);
 await renderPage(await view(3,selectedNext,next,{proof:{...proof,sessionId:'unverified-session'}}),403);await assertAbsent();
 await renderPage(await view(3,selectedNext,next,{env:{...env,DB:null}}),503);await assertAbsent();
 assert.equal(await selections(),2);assert.equal(await versions(),3);
 assert.equal((await DB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='local_public_offer_journal'").first()).n,0);
 assert.deepEqual(blocked,[]); // no outbound browser request, no real provider, no publication
 t.diagnostic('Exact local D1 selection/native history and actual detail/receipt view, 320/390/1440; no product route or publication.');
});
