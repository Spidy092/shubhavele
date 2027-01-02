import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {createLocalPublicOfferJournalStore as create} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {dispatchLocalPricingPublication as dispatch} from '../tools/rehearsal/operator-pricing-public-dispatch.mjs';

const origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_PUBLIC_OFFER_STATIC_DIST||'dist');
const root=fileURLToPath(new URL('..',import.meta.url));
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await readFile(file,'utf8')).split(/\r?\n/)){
  if(!line.trim()||line.trim().startsWith('--'))continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
test('ordinary compiled Customer reads the same explicitly published fictional pricing revision through the native catalogue carrier',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_APP_READ:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',
  AUTH_EMAIL_MODE:'capture',AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"import {createLocalPublicOfferApp} from './tools/rehearsal/public-invitation-offer-app-entry.mjs'; export default createLocalPublicOfferApp('standard-invitation');",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[];
 const spec=(name,config)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
  bindings:config,d1Databases:{DB:'fictional-private-app',PUBLIC_OFFER_JOURNAL:'fictional-public-journal'},outboundService:'no-egress'});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('app',bindings),spec('default-off',{...bindings,TEST_PUBLIC_OFFER_APP_READ:'off'}),
  {name:'pricing',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-private-pricing'}},
  {name:'writer',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-public-journal'}},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const app=await mf.getWorker('app'),off=await mf.getWorker('default-off');
 const db=await mf.getD1Database('DB','app'),writerDB=await mf.getD1Database('DB','writer');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql'])await ddl(db,'workers/application/migrations/'+name);
 await ddl(writerDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const DB=await mf.getD1Database('DB','pricing');assert.notEqual(DB,db);
 const writer=create({...bindings,DB:writerDB});assert.ok(writer);
 // Existing real native local account/session, no external email or real user.
 const email='fictional-offer-ui@example.invalid',password='Fictional offer browser passphrase '+randomBytes(12).toString('hex');
 const auth=(path,data)=>app.fetch(origin+'/api/auth/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
 const signup=await auth('sign-up/email',{name:'Fictional Offer Host',email,password});assert.equal(signup.status,200);
 const user=(await signup.json()).user;
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.ok([302,303].includes((await app.fetch(mail.url,{redirect:'manual'})).status));
 const login=await auth('sign-in/email',{email,password});assert.equal(login.status,200);
 const pair=login.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 const cookieName=pair.slice(0,pair.indexOf('=')),cookieValue=pair.slice(pair.indexOf('=')+1);
 const receipt=await app.fetch(origin+'/api/auth/get-session',{headers:{cookie:pair}});
 const identity=await receipt.json();assert.equal(identity.user.id,user.id);assert.equal(identity.user.emailVerified,true);
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 await context.addCookies([{name:cookieName,value:cookieValue,url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),writes=[],outside=[],pageErrors=[],catalogueReads=[];
 page.on('pageerror',error=>pageErrors.push(error.message));
 let latestDTO,baseline;
 const unavailable={state:'unavailable'};
 let variant='native';
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(request.method()!=='GET'){writes.push({method:request.method(),p});return route.abort();}
  if(p.startsWith('/api/')){
   if(p!=='/api/templates'&&!p.startsWith('/api/auth/')&&p!=='/api/invitations'&&!p.startsWith('/api/save-date'))return route.abort();
   const headers=await request.allHeaders();
   if(p==='/api/templates'){
    catalogueReads.push(variant);
    const response=await (variant==='default-off'?off:app).fetch(request.url(),{headers,redirect:'manual'});
    assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
    const raw=await response.text();
    assert.doesNotMatch(raw,/fixture-owner|fixture-session|operation_id|fingerprint|privateRevision|actor_subject/);
    const {publicInvitationOffer,...rest}=JSON.parse(raw);latestDTO=publicInvitationOffer;
    assert.ok(rest.templates.some(x=>x.id==='naadu'));assert.equal(rest.checkoutEnabled,false);assert.equal(rest.sandboxPrice,null);
    assert.equal(Object.hasOwn(rest,'hostingOffer'),false);
    if(baseline===undefined)baseline=rest;else assert.deepEqual(rest,baseline);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:raw});
   }
   const response=await app.fetch(request.url(),{headers,redirect:'manual'});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
  const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
  try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}
  catch{return route.abort();}
 });
 await page.goto(origin+'/app/');
 const panel=page.locator('#customer-current-offer'),values=page.locator('#customer-current-offer-values');
 const createDraft=page.getByRole('button',{name:'Create a draft',exact:true});
 const noPrice=async()=>{await expect(panel).toBeHidden();await expect(values).toBeHidden();await expect(values).toHaveText('');};
 const price=async(selling,reference)=>{
  await expect(panel).toBeVisible();await expect(values).toBeVisible();
  await expect(values).toContainText(selling);await expect(values).toContainText('12 calendar months from first successful publication');await expect(values).toContainText('Tax included.');
  if(reference===null){await expect(values.locator('s')).toHaveCount(0);await expect(values).not.toContainText('Reference price');}
  else{await expect(values.locator('s')).toHaveText(reference);await expect(values).toContainText('Reference price');}
  await expect(values).toContainText('Selling price');
  assert.equal(await panel.locator('a,form').count(),0);
  assert.equal(await panel.getByRole('button').count(),0);
 };
 const refreshNow=async()=>{const reads=catalogueReads.length;latestDTO=undefined;await page.reload();await expect(createDraft).toBeEnabled();assert.ok(catalogueReads.length>reads,'each observation needs a new native catalogue GET');};
 await expect(createDraft).toBeEnabled();await expect(page.locator('#customer-public-offer')).toHaveCount(0);await noPrice();
 assert.deepEqual(latestDTO,unavailable);
 // Existing #763 disposable synthetic private pricing fixture only. Neither its
 // DB nor its fictional authority is shared with the ordinary Customer account.
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-public-dispatch.local.sql');
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',TEST_OPERATOR_PRICING_PUBLIC_DISPATCH:'enabled',
 OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:subject,
 OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const offerId='standard-invitation';
 const publish=(revision,version=0)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239,reference=28613)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:reference,advertisedTotalTaxInclusive:true});
 const call=(command,overrides={},p=proof)=>record({...env,...overrides},p,command);
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();
 const dto=(version,sellingAmountPaisa,referenceAmountPaisa)=>({state:'available',offerId,version,currency:'INR',sellingAmountPaisa,referenceAmountPaisa,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
 const run=cmd=>dispatch(env,proof,cmd,writer);
 const snapshot=async()=>Promise.all([
  DB.prepare('SELECT * FROM operator_native_price_versions ORDER BY offer_id,revision').all(),
  DB.prepare('SELECT * FROM local_pricing_publish_intents ORDER BY operation_id').all(),
  DB.prepare('SELECT * FROM local_pricing_public_dispatch ORDER BY operation_id').all(),
  writerDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all(),
  db.prepare('SELECT * FROM payment_orders').all(),db.prepare('SELECT * FROM invitations').all()
 ]).then(r=>r.map(x=>x.results));
 async function observed(expected,selling,reference){
  const before=await snapshot();
  await refreshNow();
  assert.deepEqual(latestDTO,expected);
  if(selling===undefined)await noPrice();else await price(selling,reference);
  assert.deepEqual(await snapshot(),before);
 }
 await grant('pricing.read');await grant('pricing.edit');
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 await observed(unavailable);
 const first=publish(2);
 assert.deepEqual(await run(first),{ok:false,error:'pricing_publish_scope_required'});
 // Same existing disposable #763 scope fixture, never an actual grant.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.equal((await call(first)).ok,true);await observed(unavailable);
 assert.deepEqual(await run(first),{ok:true,state:'recorded-current',receipt:{version:1,state:'published'}});
 await observed(dto(1,17239,28613),'₹172.39','₹286.13');
 assert.equal((await executeNativePricing(env,proof,save(2,18347,18347))).status,201);
 await observed(dto(1,17239,28613),'₹172.39','₹286.13');
 const next=publish(3,1);assert.equal((await call(next)).ok,true);
 await observed(dto(1,17239,28613),'₹172.39','₹286.13');
 assert.deepEqual(await run(next),{ok:true,state:'recorded-current',receipt:{version:2,state:'published'}});
 await observed(dto(2,18347,null),'₹183.47',null);await expect(values).not.toContainText('₹172.39');
 assert.deepEqual(await run(first),{ok:true,state:'recorded-superseded',receipt:{version:1,state:'published'}});
 await observed(dto(2,18347,null),'₹183.47',null);
 variant='default-off';const beforeOff=await snapshot();await refreshNow();await noPrice();assert.equal(latestDTO,undefined);assert.deepEqual(await snapshot(),beforeOff);
 variant='native';await observed(dto(2,18347,null),'₹183.47',null);
 const remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
 assert.deepEqual(await run(remove),{ok:true,state:'recorded-current',receipt:{version:3,state:'withdrawn'}});
 await observed(unavailable);
 assert.deepEqual(await run(first),{ok:true,state:'recorded-superseded',receipt:{version:1,state:'published'}});
 await observed(unavailable);
 assert.equal((await db.prepare('SELECT count(*) n FROM payment_orders').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM invitations').first()).n,0);
 const journal=await writerDB.prepare('SELECT version FROM local_public_offer_journal ORDER BY version').all();assert.deepEqual(journal.results,[{version:1},{version:2},{version:3}]);
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(pageErrors,[]);assert.ok(catalogueReads.length>=10);
 t.diagnostic('Current ordinary compiled Customer UI read exact same fictional private-save/explicit-publication revision lifecycle from native catalogue; separate disposable private pricing and Customer DB/shared public journal, no visible private draft/selection, current v1/v2, historical replay and withdrawal on fresh read, default-off, no Customer writes or egress. No real authority, payment, production activation or open-tab freshness claim.');
});
