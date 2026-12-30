import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile,stat,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Actual local native owner and independent R2-only guest. Existing synthetic
// checkout fixture, selected initial live-object PUT fault only. No provider,
// real account, support grant, term/clock policy or customer-data change.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist'),origin='https://localhost:8788';
const wrapper=`
import app from './workers/application/index.mjs';
import {checkoutFixture} from './tests/fixtures/checkout-provider.workerd.mjs';
const fixture=checkoutFixture(app);
let outage=false,failedPuts=0;
export default {async fetch(req,env,ctx){
 const path=new URL(req.url).pathname;
 if(path==='/__fixture/c05-outage'&&req.method==='POST'){outage=(await req.json()).enabled===true;return Response.json({outage,failedPuts});}
 if(path==='/__fixture/c05-outage'&&req.method==='GET')return Response.json({outage,failedPuts});
 if(path==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 if(outage){
  const bucket=env.PUBLISHED_HTML;
  env={...env,PUBLISHED_HTML:{
   head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),delete:bucket.delete.bind(bucket),list:bucket.list.bind(bucket),
   async put(key,...args){if(key.startsWith('live/')&&key.endsWith('/index.html')){failedPuts++;throw Error('fictional initial live storage unavailable');}return bucket.put(key,...args);}
  }};
 }
 return fixture.fetch(req,env,ctx);
}};`;
test('AT-C05 local actual first paid publication failure and same-generation owner retry without duplicate payment',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],outside=[],unexpected=[],errors=[],writes=[];let runtime,browser,ctx;
 t.after(async()=>{try{if(ctx){await Promise.all(ctx.pages().map(p=>p.close()));await ctx.unrouteAll({behavior:'wait'});await ctx.close();}}
  finally{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outgoing,[]);}}});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8')}],
   r2Buckets:{PUBLISHED_HTML:'public'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('app'),guest=await runtime.getWorker('delivery'),db=await runtime.getD1Database('DB','app');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-c05-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional C05 Owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const identity=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(identity.emailVerified,true);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id,title='Fictional C05 first invitation';
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title,celebrants:'Fictional couple'}})}),200);
 const before=await db.prepare('SELECT public_id,owner_id FROM invitations WHERE id=?').bind(created.id).first();assert.equal(before.owner_id,identity.id);
 const guestUrl=origin+'/i/'+before.public_id+'/';
 const noGuest=async()=>{const r=await guest.fetch(guestUrl);assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);assert.doesNotMatch(await r.text(),/Fictional C05 first invitation/);};
 const publication=()=>app.fetch(origin+api+'/publication',{headers:{cookie}}).then(r=>json(r,200));
 const job=()=>db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=?').bind(created.id).first();
 const counts=async()=>Object.fromEntries(await Promise.all(['payment_orders','payment_captures','entitlements','publication_jobs'].map(async table=>[table,(await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n])));
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 await noGuest();const order=await json(await post(api+'/orders',{customerPhone:'9000000000'},cookie),200);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 await json(await post('/__fixture/c05-outage',{enabled:true}),200);
 const confirmed=await json(await post('/api/orders/'+order.orderId,{},cookie),200);assert.equal(confirmed.entitled,true);
 const queued=await job();assert.ok(queued);const generation=queued.generation;
 await noGuest();await json(await post('/__fixture/run-publication',{}),200);
 const failed=await job();assert.equal(failed.generation,generation);assert.equal(failed.work_state,'retry');assert.equal(failed.last_error,'publication-infrastructure-error');
 assert.equal((await publication()).url,null);await noGuest();const financial=await counts();assert.deepEqual(financial,{payment_orders:1,payment_captures:1,entitlements:1,publication_jobs:1});
 const gateway=await evidence();assert.equal(gateway.creates,1);assert.equal(gateway.confirmations,1);
 const initialFault=await json(await app.fetch(origin+'/__fixture/c05-outage'),200);assert.ok(initialFault.failedPuts>=1);
 // Existing retry backoff only; allow this same test generation to be due.
 const due=()=>db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=? AND work_state='retry'").bind(created.id,generation).run();
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   const write=req.method()==='POST'&&u.pathname===api+'/publication';
   if(!['GET','HEAD'].includes(req.method())&&!write){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
   if(write)writes.push(req.postDataJSON());
   const headers={cookie,origin};const type=req.headers()['content-type'];if(type)headers['content-type']=type;
   const context=req.headers()['x-invitation-context'];if(context!==undefined)headers['x-invitation-context']=context;
   const r=await app.fetch(req.url(),{method:req.method(),headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
   return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  }
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  if(req.method()!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/preview/')||u.pathname.startsWith('/share-preview/')){unexpected.push(req.method()+' '+u.pathname);return route.abort();}
  let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:'Not present in local static fixture'});}
 });
 await page.goto(origin+'/app/?invitation='+created.id);
 await expect(page.getByRole('heading',{name:'Edit invitation',exact:true})).toBeVisible({timeout:15000});
 await expect(page.getByLabel('Invitation title')).toHaveValue(title);
 const retry=page.getByRole('button',{name:'Retry publishing (no extra payment)',exact:true}),status=page.locator('#publication-status');
 const permanent=page.getByRole('link',{name:'Open permanent invitation',exact:true});
 const failedPanel=async()=>{
  await expect(retry).toBeVisible();await expect(retry).toBeEnabled();
  await expect(status).toHaveText('Payment is confirmed, but your invitation couldn’t be published yet. Retry the same version without paying again.');
  await expect(page.locator('#checkout')).toBeHidden();await expect(permanent).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Download invitation QR',exact:true})).toHaveCount(0);
 };
 await failedPanel();await due();
 const firstRetry=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/publication'&&r.request().method()==='POST');
 await retry.click();assert.equal((await firstRetry).status(),200);
 await failedPanel();assert.deepEqual(writes,[{generation}]);const repeated=await job();assert.equal(repeated.generation,generation);assert.equal(repeated.work_state,'retry');assert.equal(repeated.revision_id,failed.revision_id);
 assert.ok((await json(await app.fetch(origin+'/__fixture/c05-outage'),200)).failedPuts>initialFault.failedPuts);
 await noGuest();assert.deepEqual(await counts(),financial);
 await json(await post('/__fixture/c05-outage',{enabled:false}),200);await due();
 const secondRetry=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/publication'&&r.request().method()==='POST');
 await retry.click();assert.equal((await secondRetry).status(),200);
 await expect(permanent).toBeVisible({timeout:12000});assert.equal(new URL(await permanent.getAttribute('href'),origin).href,guestUrl);
 await expect(page.locator('#checkout')).toBeHidden();await expect(retry).toHaveCount(0);
 const done=await job();assert.equal(done.generation,generation);assert.equal(done.revision_id,failed.revision_id);assert.equal(done.work_state,'done');
 assert.deepEqual(writes,[{generation},{generation}]);assert.deepEqual(await counts(),financial);
 const finalStatus=await publication();assert.equal(finalStatus.liveGeneration,generation);assert.equal(new URL(finalStatus.url,origin).href,guestUrl);
 const live=await guest.fetch(guestUrl);assert.equal(live.status,200);assert.ok(live.headers.get('etag'));assert.match(await live.text(),/Fictional C05 first invitation/);
 const finalGateway=await evidence();assert.equal(finalGateway.creates,gateway.creates);assert.equal(finalGateway.confirmations,gateway.confirmations);
 assert.equal((await db.prepare('SELECT order_id FROM entitlements WHERE invitation_id=?').bind(created.id).first()).order_id,order.orderId);
 assert.equal((await db.prepare('SELECT draft_version FROM invitations WHERE id=?').bind(created.id).first()).draft_version,saved.version);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 console.log('Actual owner first paid failure shown, same generation failed retry then restored retry, independent guest 404 until success, one original capture/order/entitlement/job, no browser checkout, no support case or authority');
});
