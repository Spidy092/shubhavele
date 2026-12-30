import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// AT-A08: ordinary verified owner, existing demo→blank local draft→published guest.
// Synthetic provider fixture only; no external requests or production data.
const origin='https://localhost:8788',root=fileURLToPath(new URL('../',import.meta.url));
const wrapper=`import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
export default {async fetch(req,env,ctx){
 if(new URL(req.url).pathname==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 return fixture.fetch(req,env,ctx);
}};`;

test('AT-A08 untouched Naadu fictional demo cannot substitute sample details into an owner invitation',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[],outside=[],unexpected=[],pageErrors=[],writes=[];let runtime,browser,ownerContext,guestContext,qrContext;
 t.after(async()=>{
  // Browser route handlers must stop before the fixture Worker is disposed.
  try{for(const c of [ownerContext,guestContext,qrContext])if(c){await Promise.all(c.pages().map(p=>p.close()));await c.unrouteAll({behavior:'wait'});await c.close();}}
  finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outbound,[]);}}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'guest-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],r2Buckets:{PUBLISHED_HTML:'live'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 const app=await runtime.getWorker('app-fixture'),guest=await runtime.getWorker('guest-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(r,code)=>{assert.equal(r.status,code,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-a08-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional A08 owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const login=await post('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
 const cookie=login.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
 const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
 const count=async table=>(await db.prepare('SELECT count(*) AS n FROM '+table).first()).n;
 const empty=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),blankPath='/api/invitations/'+empty.id;
 assert.equal(empty.draft.title,'');
 const blankPublic=(await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(empty.id).first()).public_id;
 const blankGuest=origin+'/i/'+blankPublic+'/';
 // Direct owner endpoints must not substitute demo fields on an untouched empty draft.
 const denied=await post(blankPath+'/orders',{customerPhone:'9000000000'},cookie);
 assert.equal(denied.status,400);assert.equal((await denied.json()).error,'invalid_invitation_content');
 const deniedPublish=await post(blankPath+'/publish',{idempotencyKey:'fixture-a08-blank-publish'},cookie);assert.equal(deniedPublish.status,400);
 assert.equal(await count('payment_orders'),0);assert.equal(await count('entitlements'),0);assert.equal(await count('revisions'),0);assert.equal(await count('publication_jobs'),0);assert.equal((await guest.fetch(blankGuest)).status,404);
 const before=await json(await app.fetch(origin+'/__fixture/evidence'),200);assert.equal(before.creates,0);
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE);
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ownerContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const ownerPage=await ownerContext.newPage();ownerPage.on('pageerror',e=>pageErrors.push(e.message));const dist=resolve(root,'dist');
 await ownerContext.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  // Exact compiled demo CTA intentionally targets the canonical apex. Map
  // this one known navigation to the isolated local fixture, never fetch production.
  if(req.isNavigationRequest()&&req.method()==='GET'&&u.href==='https://shubhavele.life/app/?template=naadu')return route.fulfill({status:302,headers:{location:origin+'/app/?template=naadu'}});
  // Block all external network, images and audio; only text and local controls exercised.
  if(u.origin!==origin||['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(u.pathname.startsWith('/api/')){
   const expectedWrite=req.method()==='POST'&&u.pathname==='/api/invitations/claim-local';
   if(!['GET','HEAD'].includes(req.method())&&!expectedWrite){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
   if(expectedWrite)writes.push({method:req.method(),path:u.pathname,body:req.postDataJSON()});
   const headers={cookie,origin},type=req.headers()['content-type'];if(type)headers['content-type']=type;
   const ctx=req.headers()['x-invitation-context'];if(ctx!==undefined)headers['x-invitation-context']=ctx;
   const res=await app.fetch(req.url(),{method:req.method(),headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  }
  if(req.method()!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/preview/')){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
  let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in local static fixture'});}
 });
 const sample=['Anand Menon','Divya Pillai','AnandWedsDivya','Vellavoor','2027-01-23','Menon Family Home','The tea shop, where it began'];
 const demo=await ownerPage.goto(origin+'/invitations/naadu/');assert.equal(demo.status(),200);
 const releasedDemo=await demo.text();for(const value of sample)assert.ok(releasedDemo.includes(value),'expected sample in original demo: '+value);
 const openStudio=ownerPage.getByRole('link',{name:'Customize Naadu',exact:true});await expect(openStudio).toHaveAttribute('href','https://shubhavele.life/app/?template=naadu');await openStudio.click();
 await expect(ownerPage).toHaveURL(origin+'/app/?template=naadu');await expect(ownerPage.getByRole('heading',{name:'Create your invitation'})).toBeVisible();
 const title=ownerPage.locator('#guest-title'),names=ownerPage.locator('#guest-celebrants'),claim=ownerPage.locator('#guest-claim');
 await expect(title).toHaveValue('');await expect(names).toHaveValue('');await expect(claim).toBeVisible();await expect(claim).toBeDisabled();
 await ownerPage.getByRole('button',{name:'Preview invitation'}).click();const preview=ownerPage.frameLocator('#guest-preview');
 for(const value of sample)await expect(preview.getByText(value,{exact:false})).toHaveCount(0);
 assert.deepEqual(writes,[]);assert.equal(await count('invitations'),1,'untouched demo may not create public or customer draft');
 const titleText='Fictional owner own celebration',namesText='Fictional owner supplied names',storyText='A distinct story supplied by the fictional owner';
 await title.fill(titleText);await names.fill(namesText);await ownerPage.locator('#guest-add-section').click();await ownerPage.getByLabel('Section 1 title',{exact:true}).fill('Our own story');await ownerPage.getByLabel('Section 1 text',{exact:true}).fill(storyText);
 await expect(ownerPage.locator('#guest-save-status')).toHaveText('Saved on this device');await expect(claim).toBeEnabled();
 await claim.click();const savedLink=ownerPage.getByRole('link',{name:'Open saved draft'});await expect(savedLink).toBeVisible();
 const href=await savedLink.getAttribute('href');assert.match(href,/^\/app\/\?invitation=[a-f0-9-]{36}$/);const id=new URL(origin+href).searchParams.get('invitation'),api='/api/invitations/'+id;
 assert.equal(await count('invitations'),2);assert.equal(writes.length,1);assert.equal(writes[0].path,'/api/invitations/claim-local');
 const record=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(id).first();const persisted=JSON.parse(record.draft);
 assert.equal(persisted.title,titleText);assert.equal(persisted.celebrants,namesText);assert.equal(persisted.eventDate,'');assert.equal(persisted.sections.length,1);assert.equal(persisted.sections[0].text,storyText);
 for(const value of sample)assert.ok(!record.draft.includes(value),'sample omitted from saved data: '+value);
 await savedLink.click();await expect(ownerPage.locator('#draft-form [name="title"]')).toHaveValue(titleText);await expect(ownerPage.locator('#draft-form [name="eventDate"]')).toHaveValue('');
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();assert.equal((await json(await post('/api/orders/'+order.orderId,{},cookie),200)).entitled,true);
 const stablePath='/i/'+record.public_id+'/',stableURL=origin+stablePath;assert.equal((await guest.fetch(stableURL)).status,404);
 await json(await post('/__fixture/run-publication',{}),200);
 guestContext=await browser.newContext({viewport:{width:390,height:844},javaScriptEnabled:false,serviceWorkers:'block'});
 const guestPage=await guestContext.newPage();
 await guestContext.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin||['image','media'].includes(req.resourceType()))return route.abort();
  if(req.method()!=='GET'||u.pathname!==stablePath||u.search){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
  const res=await guest.fetch(req.url());return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
 });
 const response=await guestPage.goto(stableURL);assert.equal(response.status(),200);const html=await response.text();
 await expect(guestPage.getByRole('heading',{name:titleText,exact:true})).toBeVisible();await expect(guestPage.getByText(namesText,{exact:true})).toBeVisible();await expect(guestPage.getByText(storyText,{exact:true})).toBeVisible();
 for(const value of sample)assert.ok(!html.includes(value),'sample omitted from complete guest response: '+value);
 await expect(guestPage.locator('time[datetime]')).toHaveCount(0);assert.deepEqual(await guestContext.cookies(),[]);
 assert.equal(await count('payment_orders'),1);assert.equal(await count('entitlements'),1);assert.equal(await count('publication_live'),1);assert.equal((await guest.fetch(blankGuest)).status,404);
 const counts=await json(await app.fetch(origin+'/__fixture/evidence'),200);assert.equal(counts.creates,1);assert.equal(counts.confirmations,1);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('AT-A08 local mounted Naadu: original untouched demo markers not copied into guest-local draft or published owner facts; blank draft order/publish rejected without payment/entitlement; explicit personal fictional details only in actual guest output. Imported sample marker/reintroduction not mounted.');
});
