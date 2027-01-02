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
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {recordLocalPricingPublishIntent as record} from '../tools/rehearsal/operator-pricing-publish-intent.mjs';
import {commitLocalPricingAtomicDecision as commit} from '../tools/rehearsal/operator-pricing-atomic-decision.mjs';
import {createLocalAtomicOfferMaterializer as materializer} from '../tools/rehearsal/operator-pricing-atomic-delivery.mjs';

const origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_PUBLIC_OFFER_REVIEW_STATIC_DIST||'dist');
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

const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('ordinary compiled Customer deliberately rechecks the same current local offer and saved draft without checkout',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_APP_READ:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',
 TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DELIVERY:'enabled',
 TEST_CUSTOMER_OFFER_REVIEW:'enabled',TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'local-v1',
 AUTH_EMAIL_MODE:'capture',AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex')};
 // Exact actual positive composition; extra worker variants below are
 // fixture-only negative tests, not alternate producer or checkout routes.
 const wrapper=`
import {createApp} from './workers/application/index.mjs';
import {createLocalCustomerOfferReviewApp} from './tools/rehearsal/customer-offer-review-app-entry.mjs';
import {createLocalAtomicOfferPairReader} from './tools/rehearsal/operator-pricing-atomic-delivery.mjs';
const positive=createLocalCustomerOfferReviewApp('standard-invitation');
const readSameAtomicPair=async env=>{
 if(!env?.DB||env.DB===env.ATOMIC_PRICING_AUTHORITY||env.DB===env.PUBLIC_OFFER_JOURNAL)return null;
 const read=createLocalAtomicOfferPairReader(env,'standard-invitation');
 return typeof read==='function'?read():null;
};
// Deliberately different callback identity, same exact real atomic pair.
const mismatch=createApp({readPublicInvitationOffer:readSameAtomicPair,readCustomerOfferReview:env=>readSameAtomicPair(env)});
// Explicit synthetic negative only: change public ID within both exact
// compact DTOs to prove standard-only gating, not premium authority/eligibility.
const syntheticPremium=async env=>{
 const pair=await readSameAtomicPair(env);if(!pair)return null;
 return {snapshotJSON:JSON.stringify({...JSON.parse(pair.snapshotJSON),offerId:'premium-invitation'}),
  currentPointerJSON:JSON.stringify({...JSON.parse(pair.currentPointerJSON),offerId:'premium-invitation'})};
};
const premium=createApp({readPublicInvitationOffer:syntheticPremium,readCustomerOfferReview:syntheticPremium});
export default {fetch(req,env,ctx){
 const variant=env.TEST_FIXTURE_REVIEW_VARIANT;
 return (variant==='mismatch'?mismatch:variant==='synthetic-premium'?premium:positive).fetch(req,env,ctx);
}};
`;
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[];
 const spec=(name,config)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
  bindings:config,d1Databases:{DB:'fictional-private-app',ATOMIC_PRICING_AUTHORITY:'fictional-private-pricing',PUBLIC_OFFER_JOURNAL:'fictional-public-journal'},
  r2Buckets:{DRAFTS:'private-drafts',PUBLISHED_HTML:'public-html',PUBLIC_ASSETS:'public-assets'},outboundService:'no-egress'});
 const isolated=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database}});
 const {TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:atomicMode,...withoutAtomic}=bindings;assert.equal(atomicMode,'local-v1');
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('app',bindings),spec('default-off',{...bindings,TEST_CUSTOMER_OFFER_REVIEW:'off'}),
  spec('atomic-absent',withoutAtomic),spec('atomic-invalid',{...bindings,TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT:'off'}),
  spec('mismatched-adapter',{...bindings,TEST_FIXTURE_REVIEW_VARIANT:'mismatch'}),
  spec('synthetic-premium',{...bindings,TEST_FIXTURE_REVIEW_VARIANT:'synthetic-premium'}),
  isolated('pricing','fictional-private-pricing'),isolated('writer','fictional-public-journal'),
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const app=await mf.getWorker('app'),off=await mf.getWorker('default-off');
 const db=await mf.getD1Database('DB','app'),publicDB=await mf.getD1Database('DB','writer'),DB=await mf.getD1Database('DB','pricing');
 assert.notEqual(DB,db);assert.notEqual(DB,publicDB);assert.notEqual(db,publicDB);
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await ddl(db,'workers/application/migrations/'+name);
 // Actual verified local native customer accounts and persisted ordinary draft revisions.
 const callJSON=async(path,method='GET',body,cookie,extraHeaders={})=>app.fetch(origin+path,{method,headers:{...(method!=='GET'?{origin,'content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...extraHeaders},...(body===undefined?{}:{body:JSON.stringify(body)})});
 async function account(label){
  const email='fictional-offer-review-'+label+'@example.invalid',password='Fictional offer review passphrase '+randomBytes(12).toString('hex');
  const old=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  const signup=await callJSON('/api/auth/sign-up/email','POST',{name:'Fictional '+label,email,password});assert.equal(signup.status,200);
  const user=(await signup.json()).user;
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!old.has(x.id));
  assert.equal(rows.length,1);const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  assert.ok([302,303].includes((await app.fetch(mail.url,{redirect:'manual'})).status));
  const login=await callJSON('/api/auth/sign-in/email','POST',{email,password});assert.equal(login.status,200);
  const cookie=login.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
  const receipt=await callJSON('/api/auth/get-session','GET',undefined,cookie);
  const identity=await receipt.json();assert.equal(identity.user.id,user.id);assert.equal(identity.user.emailVerified,true);
  return {cookie,id:user.id};
 }
 const owner=await account('owner'),other=await account('other');assert.notEqual(owner.id,other.id);
 const makeDraft=async(actor,title)=>{
  const headers={'x-invitation-context':encodeURIComponent(actor.id)};
  const created=await callJSON('/api/invitations','POST',{templateId:'naadu'},actor.cookie,headers);assert.equal(created.status,201);
  const draft=await created.json(),api='/api/invitations/'+draft.id;
  const saved=await callJSON(api,'PUT',{version:draft.version,draft:{...draft.draft,title,celebrants:'Fictional hosts'}},actor.cookie,headers);
  assert.equal(saved.status,200);const value=await saved.json();
  const detail=await callJSON(api,'GET',undefined,actor.cookie,headers);assert.equal(detail.status,200);
  const exact=await detail.json();assert.equal(exact.id,draft.id);assert.equal(exact.version,value.version);
  assert.deepEqual(exact.ordinaryCapability.pins,{schema:1,template:1,renderer:1});
  if(exact.draft._versions!==undefined)assert.deepEqual(exact.draft._versions,exact.ordinaryCapability.pins);
  return {id:draft.id,api,version:value.version,title,actor};
 };
 const A=await makeDraft(owner,'Fictional offer review A'),B=await makeDraft(owner,'Fictional offer review B'),C=await makeDraft(other,'Fictional other account C');
 // Exact existing #763 synthetic local proof fixture, not an actual role,
 // login or production operation. Distinct fictional journal only; no product route or provider.
 for(const file of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+file);
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-publish-intent.local.sql');
 await ddl(DB,'tools/rehearsal/migrations/operator-pricing-atomic-decision.local.sql');
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const now=Date.now()-2000,subject='fixture-owner',sessionId='fixture-session';
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(subject,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,'fictional-cookie',?,?,?)").bind(sessionId,new Date(now+300000).toISOString(),now,now,subject).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(subject).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(subject).run();
 const proof={subject,sessionId,issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES(?,?,1,?,?,?)").bind(sessionId,subject,'a'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',
 OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:subject,
 OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const offerId='standard-invitation';
 const deliveryEnv={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_ATOMIC_DECISION:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',TEST_OPERATOR_PRICING_ATOMIC_DELIVERY:'enabled',ATOMIC_PRICING_AUTHORITY:DB,PUBLIC_OFFER_JOURNAL:publicDB};
 const rel=materializer(deliveryEnv,offerId);assert.ok(rel);
 const publish=(revision,version=0)=>({action:'publish',offerId,privateRevision:revision,expectedPublicVersion:version,operationId:crypto.randomUUID()});
 const save=(revision,amount=17239,reference=28613)=>({action:'revise',offerId,expectedRevision:revision,operation:crypto.randomUUID(),reason:'owner-adjustment',amountPaisa:amount,storageBytes:null,photoCount:null,trialDays:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,referenceAmountPaisa:reference,advertisedTotalTaxInclusive:true});
 const call=(command,overrides={},p=proof)=>record({...env,...overrides},p,command);
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fictional-admin',?)").bind(subject,action,now).run();

 // Disposable native pricing proof already used by #1003, not a real permission.
 const recorded=(version,action)=>({ok:true,state:'decision-current',receipt:{version,action}});
 const materialized=(version,action)=>({ok:true,state:'materialization-recorded',receipt:{version,action}});
 await grant('pricing.read');await grant('pricing.edit');
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture-admin',?)").bind(subject,now).run();
 assert.equal((await executeNativePricing(env,proof,save(1))).status,201);
 const first=publish(2,0);assert.equal((await call(first)).ok,true);
 assert.deepEqual(await commit(env,proof,first),recorded(1,'publish'));
 assert.deepEqual(await rel.materialize(1),materialized(1,'publish'));
 const marker=version=>({contract:'local-customer-offer-review/v1',available:true,offerId,version});
 const dto=version=>({state:'available',offerId,version,currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
 const noCheckout=data=>{
  assert.equal(data.checkoutEnabled,false);assert.equal(data.sandboxPrice,null);assert.equal(data.paymentCheckEnabled,false);
  for(const key of ['resumeOnly','hostingOffer','saleEndsAt','testSubscriptionsEnabled','teamTestCheckoutOnly'])assert.equal(Object.hasOwn(data,key),false,key);
 };
 // Equal public monetary terms but different exact version. This validation
 // does not infer real eligibility, ship an offer, or create a quote/order.
 const catalogueNative=async(worker=app,path='/api/templates',headers={})=>{
  const response=await worker.fetch(origin+path,{headers});assert.equal(response.status,200);const data=await response.json();noCheckout(data);return data;
 };
 let d=await catalogueNative(off);assert.deepEqual(d.publicInvitationOffer,dto(1));assert.equal(Object.hasOwn(d,'customerOfferReview'),false);
 d=await catalogueNative(app,'/api/templates?unexpected=1');assert.equal(Object.hasOwn(d,'customerOfferReview'),false);
 d=await catalogueNative();assert.deepEqual(d.customerOfferReview,marker(1));
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 async function setCookie(actor){
  const pair=actor.cookie,i=pair.indexOf('=');
  await context.clearCookies();await context.addCookies([{name:pair.slice(0,i),value:pair.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 }
 await setCookie(owner);
 const page=await context.newPage(),writes=[],outside=[],pageErrors=[],reads=[],unexpected=[],catalogueObservations=[];
 page.on('pageerror',error=>pageErrors.push(error.message));
 let hold=null,lastCatalogue,variant='native';
 const knownPaths=new Set([A.api,B.api,C.api].flatMap(path=>[path,path+'/previews',path+'/orders',path+'/publication']));
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(request.method()!=='GET'){writes.push({method:request.method(),p});return route.abort();}
  if(p.startsWith('/api/')){
   if(!(p==='/api/templates'&&!url.search||p.startsWith('/api/auth/')||p==='/api/invitations'||knownPaths.has(p)||p==='/api/save-date/capabilities'&&!url.search)){unexpected.push(p);return route.abort();}
   const headers=await request.allHeaders();
   const response=await (p==='/api/templates'&&variant==='default-off'?off:app).fetch(request.url(),{headers,redirect:'manual'});
   const raw=Buffer.from(await response.arrayBuffer());
   reads.push({p,status:response.status,context:headers['x-invitation-context']??null});
   if(p==='/api/templates'){
    assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
    lastCatalogue=JSON.parse(raw);noCheckout(lastCatalogue);
    catalogueObservations.push(lastCatalogue.customerOfferReview?.version??null);
    assert.doesNotMatch(raw.toString(),/fixture-owner|fixture-session|operation_id|fingerprint|privateRevision|actor_subject/);
   }
   // Hold ONLY an already-real native response. This cannot confer success.
   if(hold&&hold.p===p&&!hold.taken){const h=hold;h.taken=true;h.ready.resolve();await h.release.promise;}
   try{return await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:raw});}
   catch(error){if(!page.isClosed()&&!/aborted|closed|handled|Request interception/i.test(String(error)))throw error;}
  }
  if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
  const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
  try{return await route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}
  catch{return route.abort();}
 });
 const panel=page.locator('#customer-local-offer-review'),check=page.locator('#customer-local-offer-review-check'),status=page.locator('#customer-local-offer-review-status');
 const price=page.locator('#customer-current-offer-values'),saved=page.locator('#save-state');
 const createButton=page.getByRole('button',{name:'Create a draft',exact:true});
 const checked='Offer checked for this saved draft. No payment is available here.';
 const changed='The offer changed. Review the displayed terms, then check again.';
 const unavailable='The current offer could not be confirmed. Reload this page and try again.';
 const count=p=>reads.filter(r=>r.p===p).length;
 const pick=async x=>{
  const prior=count(x.api);await page.locator('#invite-list button[data-id="'+x.id+'"]').click();
  await expect.poll(()=>count(x.api)).toBeGreaterThan(prior);
  await expect(saved).toHaveAttribute('data-save-status','saved');
 };
 const snapshot=async()=>Promise.all([
  ...['invitations','revisions','media','preview_grants','reconciliation_cooldowns','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'].map(table=>db.prepare('SELECT * FROM '+table).all()),
  DB.prepare('SELECT * FROM operator_native_price_versions ORDER BY offer_id,revision').all(),
  DB.prepare('SELECT * FROM local_pricing_publish_intents ORDER BY operation_id').all(),
  DB.prepare('SELECT * FROM local_pricing_atomic_decisions ORDER BY offer_id,version').all(),
  publicDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()
 ]).then(r=>r.map(x=>x.results));
 const unchanged=async fn=>{const before=await snapshot();await fn();assert.deepEqual(await snapshot(),before);};
 // Direct native negative probes while the same actual v1 is current.
 // No additional browser run, no new price/role/fixture mutation.
 await unchanged(async()=>{
  const noMarker=data=>{assert.equal(Object.hasOwn(data,'customerOfferReview'),false);};
  for(const name of ['atomic-absent','atomic-invalid','mismatched-adapter']){
   const data=await catalogueNative(await mf.getWorker(name));assert.deepEqual(data.publicInvitationOffer,dto(1));noMarker(data);
  }
  for(const [path,headers] of [
   ['/api/templates?unexpected=1',{}],['/api/templates',{origin:'https://other.invalid'}],
   ['/api/templates',{'sec-fetch-site':'cross-site'}],['/api/templates',{'sec-fetch-site':'same-site'}]
  ]){
   const response=await app.fetch(origin+path,{headers});
   assert.ok(response.status===200||response.status===403,'expected native passive read or origin denial: '+path+' '+JSON.stringify(headers));
   if(response.status===200){const data=await response.json();noCheckout(data);assert.deepEqual(data.publicInvitationOffer,dto(1));noMarker(data);}
   else {const raw=await response.text();assert.ok(!raw.includes('customerOfferReview')&&!raw.includes('publicInvitationOffer'),'denied origin must expose no offer or marker');}
  }
  const head=await app.fetch(origin+'/api/templates',{method:'HEAD'});assert.equal(head.status,200);
  assert.equal(head.headers.get('cache-control'),'no-store');
  // HTTP HEAD may suppress body; if the native fixture gives it to us,
  // inspect no capability or public pair. Never infer a positive response.
  const headBody=await head.text();
  if(headBody){const data=JSON.parse(headBody);noCheckout(data);noMarker(data);assert.equal(Object.hasOwn(data,'publicInvitationOffer'),false);}
  const passivePremium=await catalogueNative(await mf.getWorker('synthetic-premium'));
  assert.deepEqual(passivePremium.publicInvitationOffer,{...dto(1),offerId:'premium-invitation'});noMarker(passivePremium);
  assert.deepEqual((await catalogueNative()).customerOfferReview,marker(1));
 });
 const currentStatus=async(want,selected,version)=>{
  await expect(check).toBeEnabled();
  const catalogues=count('/api/templates'),sessions=count('/api/auth/get-session'),details=count(selected.api);
  await check.click();await expect(status).toHaveText(want);
  assert.equal(count('/api/templates'),catalogues+1);
  assert.equal(count('/api/auth/get-session'),sessions+2);
  assert.equal(count(selected.api),details+1);
  assert.equal(reads.filter(x=>x.p===selected.api).at(-1).context,encodeURIComponent(selected.actor.id));
  assert.deepEqual(lastCatalogue.customerOfferReview,marker(version));assert.deepEqual(lastCatalogue.publicInvitationOffer,dto(version));await expect(price).toContainText('₹172.39');
 };
 const holdNext=path=>{
  assert.equal(hold,null);const h={p:path,taken:false,ready:deferred(),release:deferred()};hold=h;
  return {ready:()=>expect.poll(()=>h.taken).toBe(true),release(){hold=null;h.release.resolve();}};
 };
 // Build-gated ordinary UI, not the older standalone local offer display.
 await page.goto(origin+'/app/');await expect(createButton).toBeEnabled();await expect(page.locator('#customer-public-offer')).toHaveCount(0);
 await expect(panel).toBeHidden();await pick(A);
 await expect(check).toBeEnabled();await expect(status).toHaveText('');
 await unchanged(async()=>{await currentStatus(checked,A,1);});
 // Observe actual status mutations, including any transient stale success.
 const resetStatusHistory=()=>page.evaluate(()=>{
  window.__offerReviewHistoryObserver?.disconnect();
  const status=document.getElementById('customer-local-offer-review-status');
  window.__offerReviewHistory=[];
  window.__offerReviewHistoryObserver=new MutationObserver(records=>{
   for(const item of records)for(const node of item.addedNodes)window.__offerReviewHistory.push(node.textContent);
  });
  window.__offerReviewHistoryObserver.observe(status,{childList:true,subtree:true,characterData:true});
 });
 const neverChecked=async()=>assert.ok(!(await page.evaluate(()=>window.__offerReviewHistory)).includes(checked),'a held stale response must never show checked');
 // Causal price race: displayed native v1 already exists; actual saved A detail
 // is received and held before the fresh catalogue request; only then does the
 // same-price authority advance to v2. The final read must see v2.
 const beforeFirstRace=await snapshot(),firstRaceReads=count('/api/templates'),firstDetailReads=count(A.api);
 await resetStatusHistory();
 const aHeld=holdNext(A.api);
 let afterPriceMutation;
 try{
  await check.click();await aHeld.ready();await expect(status).toContainText('Checking');
  assert.equal(count('/api/templates'),firstRaceReads);
  assert.equal(count(A.api),firstDetailReads+1);
  assert.deepEqual(lastCatalogue.customerOfferReview,marker(1));
  assert.deepEqual(await snapshot(),beforeFirstRace);
  assert.equal((await executeNativePricing(env,proof,save(2))).status,201);
  const second=publish(3,1);assert.equal((await call(second)).ok,true);
  assert.deepEqual(await commit(env,proof,second),recorded(2,'publish'));
  assert.deepEqual(await rel.materialize(2),materialized(2,'publish'));
  afterPriceMutation=await snapshot();
  assert.deepEqual(afterPriceMutation.slice(0,-4),beforeFirstRace.slice(0,-4));
 }finally{aHeld.release();}
 await expect(status).toHaveText(changed);
 assert.equal(count('/api/templates'),firstRaceReads+1);
 assert.deepEqual(catalogueObservations.slice(firstRaceReads),[2]);
 assert.deepEqual(lastCatalogue.customerOfferReview,marker(2));assert.deepEqual(lastCatalogue.publicInvitationOffer,dto(2));
 await expect(price).toContainText('₹172.39');await neverChecked();
 assert.deepEqual(await snapshot(),afterPriceMutation);
 // Deliberate second review now confirms exactly the new version, then the
 // original draft-identity switch independently cancels a late real response.
 await unchanged(async()=>{
  await currentStatus(checked,A,2);
  await resetStatusHistory();
  const h=holdNext(A.api);
  try{await check.click();await h.ready();await expect(status).toContainText('Checking');
   await pick(B);await expect(status).toHaveText('');
  }finally{h.release();}
  await expect(check).toBeEnabled();await expect(status).toHaveText('');await neverChecked();
  await currentStatus(checked,B,2);
 });
 // Causal identity race: cookie switch while old owner B's genuine detail is
 // held. NO focus event or manual revalidation. The action's own post-detail
 // session read must detect the change and request native scope revalidation.
 await unchanged(async()=>{
  await resetStatusHistory();
  const beforeSessions=count('/api/auth/get-session'),beforeDetails=count(B.api);
  const h=holdNext(B.api);
  let sessionsAtSwitch;
  try{
   await check.click();await h.ready();await expect(status).toContainText('Checking');
   assert.equal(count(B.api),beforeDetails+1);
   sessionsAtSwitch=count('/api/auth/get-session');
   assert.equal(sessionsAtSwitch,beforeSessions+1);
   await setCookie(other);
   // While the old body remains blocked, account UI is still B and pending.
   // setCookie itself must not become a substitute revalidation in this test.
   assert.equal(count('/api/auth/get-session'),sessionsAtSwitch);
   await expect(page.locator('#invite-list button[data-id="'+B.id+'"]')).toBeVisible();
   await expect(status).toContainText('Checking');
  }finally{h.release();}
  await expect(page.locator('#invite-list button[data-id="'+C.id+'"]')).toBeVisible();
  await expect(page.locator('#invite-list button[data-id="'+B.id+'"]')).toHaveCount(0);
  assert.ok(count('/api/auth/get-session')>=sessionsAtSwitch+2,'post-detail native session read plus actual revalidation');
  await expect(panel).toBeHidden();await expect(status).toHaveText('');await neverChecked();
  await pick(C);await expect(check).toBeEnabled();await expect(status).toHaveText('');
  await currentStatus(checked,C,2);
 });
 // The default-off native server with the same exact public pair must never
 // mount a review-capable panel merely because the static build was enabled.
 variant='default-off';await page.reload();await expect(createButton).toBeEnabled();await pick(C);
 await expect(panel).toBeHidden();await expect(status).toHaveText('');assert.equal(Object.hasOwn(lastCatalogue,'customerOfferReview'),false);
 variant='native';await page.reload();await expect(createButton).toBeEnabled();await pick(C);await expect(check).toBeEnabled();
 // Causal withdrawal race: native C detail already received and held while
 // displayed catalogue still has v2. Commit v3 BEFORE releasing; no materialization
 // yet. Final catalogue's native authority check must reject stale journal v2.
 const beforeWithdraw=await snapshot(),withdrawReads=count('/api/templates'),withdrawDetails=count(C.api);
 await resetStatusHistory();const cHeld=holdNext(C.api);let afterWithdraw;
 try{
  await check.click();await cHeld.ready();await expect(status).toContainText('Checking');
  assert.equal(count('/api/templates'),withdrawReads);assert.equal(count(C.api),withdrawDetails+1);
  assert.deepEqual(lastCatalogue.customerOfferReview,marker(2));
  assert.deepEqual(await snapshot(),beforeWithdraw);
  const remove={action:'withdraw',offerId,privateRevision:null,expectedPublicVersion:2,operationId:crypto.randomUUID()};
  assert.deepEqual(await commit(env,proof,remove),recorded(3,'withdraw'));
  afterWithdraw=await snapshot();
  assert.deepEqual(afterWithdraw.slice(0,-4),beforeWithdraw.slice(0,-4));
  assert.deepEqual(afterWithdraw.at(-1),beforeWithdraw.at(-1),'journal intentionally not materialized yet');
 }finally{cHeld.release();}
 await expect(status).toHaveText(unavailable);
 assert.equal(count('/api/templates'),withdrawReads+1);
 assert.deepEqual(catalogueObservations.slice(withdrawReads),[null]);
 assert.deepEqual(lastCatalogue.publicInvitationOffer,{state:'unavailable'});
 assert.equal(Object.hasOwn(lastCatalogue,'customerOfferReview'),false);await expect(check).toBeDisabled();await expect(price).toBeHidden();
 await neverChecked();assert.deepEqual(await snapshot(),afterWithdraw);
 assert.deepEqual(await rel.materialize(3),materialized(3,'withdraw'));
 await unchanged(async()=>{
  await page.reload();await expect(createButton).toBeEnabled();await pick(C);await expect(panel).toBeHidden();await expect(status).toHaveText('');
  assert.deepEqual(lastCatalogue.publicInvitationOffer,{state:'unavailable'});
 });
 for(const table of ['revisions','media','preview_grants','reconciliation_cooldowns','payment_orders','payment_captures','entitlements','publication_jobs','publication_live'])
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n,0,table);
 for(const binding of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS']){
  const bucket=await mf.getR2Bucket(binding,'app');assert.deepEqual((await bucket.list()).objects,[]);
 }
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('Actual ordinary compiled browser rechecks exact atomic current offer and native verified saved draft; same-price version changes require fresh review, account and draft switch discard delayed native responses, default-off and authority withdrawal fail closed. No browser writes, checkout, orders, provider, payment, entitlement, publishing or formal acceptance.');
});
