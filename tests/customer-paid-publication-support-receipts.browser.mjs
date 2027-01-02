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
let outage=false,failedPuts=0,expireNext=null,expiredAttempts=0;
export default {async fetch(req,env,ctx){
 const path=new URL(req.url).pathname;
 if(path==='/__fixture/c05-outage'&&req.method==='POST'){const input=await req.json();outage=input.enabled===true;expireNext=input.expireNext??null;return Response.json({outage,failedPuts,expiredAttempts});}
 if(path==='/__fixture/c05-outage'&&req.method==='GET')return Response.json({outage,failedPuts,expiredAttempts});
 if(path==='/__fixture/pay-owned-local-order'&&req.method==='POST'){
  const {session}=await req.json();
  return fixture.fetch(new Request(env.TEST_GATEWAY_ORIGIN+'/__fixture/pay',{method:'POST',headers:{origin:env.TEST_GATEWAY_ORIGIN},body:new URLSearchParams({session})}),env,ctx);
 }
 if(outage){
  const bucket=env.PUBLISHED_HTML;
  env={...env,PUBLISHED_HTML:{
   head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),delete:bucket.delete.bind(bucket),list:bucket.list.bind(bucket),
   async put(key,...args){if(key.startsWith('live/')&&key.endsWith('/index.html')){failedPuts++;
    if(expireNext){const exact=expireNext;expireNext=null;
     const changed=await env.DB.prepare("UPDATE publication_jobs SET lease_until=0 WHERE invitation_id=? AND generation=? AND work_state='running' AND lease_id IS NOT NULL").bind(exact.invitationId,exact.generation).run();
     if(changed.meta.changes===1)expiredAttempts++;
    }
    throw Error('fictional initial live storage unavailable');}return bucket.put(key,...args);}
  }};
 }
 return fixture.fetch(req,env,ctx);
}};`;
test('local paid publication retry links to generic support and keeps sanitized winning-attempt failure receipts',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  TEST_SUPPORT_INTAKE:'enabled',TEST_PUBLICATION_FAILURE_RECEIPTS:'enabled',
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
 // Existing gated ordinary support schema and new failure receipt schema;
 // install only in this disposable isolated local DB, not a production migration.
 async function applyOptional(path){
  const sql=await readFile(resolve(root,path),'utf8');
  let statement='',trigger=false;
  for(const line of sql.split(/\r?\n/)){
   const s=line.trim();if(!s||s.startsWith('--'))continue;
   statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
   if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(statement).run();statement='';trigger=false}
  }
  assert.equal(statement,'');
 }
 await applyOptional('workers/application/optional-migrations/support-intake/0001.sql');
 await applyOptional('tools/rehearsal/migrations/publication-failure-receipts.local.sql');
 const failureReceipts=async()=> (await db.prepare('SELECT * FROM local_publication_failure_receipts ORDER BY invitation_id,generation,attempt').all()).results;
 const caseRows=async()=>Promise.all(['support_intake_requests','support_intake_events'].map(async table=>(await db.prepare('SELECT * FROM '+table).all()).results));
 assert.deepEqual(await failureReceipts(),[]);assert.deepEqual(await caseRows(),[[],[]]);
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
 const queued=await job();assert.ok(queued);const generation=queued.generation;assert.equal(generation,1);assert.deepEqual(await failureReceipts(),[]);
 await noGuest();await json(await post('/__fixture/run-publication',{}),200);
 const failed=await job();assert.equal(failed.generation,generation);assert.equal(failed.work_state,'retry');assert.equal(failed.last_error,'publication-infrastructure-error');
 const verifyReceipt=(row,jobRow)=>{
  assert.deepEqual(Object.keys(row).sort(),['attempt','failure_category','generation','invitation_id','recorded_at']);
  assert.equal(row.invitation_id,created.id);assert.equal(row.generation,generation);
  assert.equal(row.attempt,jobRow.attempts);assert.ok(Number.isSafeInteger(row.attempt)&&row.attempt>0);
  assert.equal(row.failure_category,'infrastructure');assert.ok(Number.isSafeInteger(row.recorded_at)&&row.recorded_at>0);
 };
 const firstReceipts=await failureReceipts();assert.equal(firstReceipts.length,1);verifyReceipt(firstReceipts[0],failed);
 assert.deepEqual(await caseRows(),[[],[]]);
 assert.equal((await publication()).url,null);await noGuest();const financial=await counts();assert.deepEqual(financial,{payment_orders:1,payment_captures:1,entitlements:1,publication_jobs:1});
 const gateway=await evidence();assert.equal(gateway.creates,1);assert.equal(gateway.confirmations,1);
 const initialFault=await json(await app.fetch(origin+'/__fixture/c05-outage'),200);assert.ok(initialFault.failedPuts>=1);
 // Existing retry backoff only; allow this same test generation to be due.
 const due=()=>db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=? AND work_state='retry'").bind(created.id,generation).run();
 // Exact existing claim, then expire only its lease while the real live PUT
 // is failing. Existing retry semantics survive; stale attempt mints no receipt.
 await json(await post('/__fixture/c05-outage',{enabled:true,expireNext:{invitationId:created.id,generation}}),200);
 await due();await json(await post('/__fixture/run-publication',{}),200);
 assert.equal((await json(await app.fetch(origin+'/__fixture/c05-outage'),200)).expiredAttempts,1);
 const expiredAttempt=await job();assert.equal(expiredAttempt.work_state,'retry');assert.ok(expiredAttempt.attempts>failed.attempts);
 assert.deepEqual(await failureReceipts(),firstReceipts);assert.deepEqual(await counts(),financial);
 await noGuest();
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,secure:true,httpOnly:true,sameSite:'Lax'}]);
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 let failStatusRead=false;
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(u.pathname.startsWith('/api/')){
   const write=req.method()==='POST'&&u.pathname===api+'/publication';
   if(failStatusRead&&req.method()==='GET'&&u.pathname===api+'/publication'){failStatusRead=false;return route.fulfill({status:503,contentType:'application/json',body:'{"error":"temporary_failure"}'});}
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
 const support=page.locator('#publication-support');
 const failedPanel=async()=>{
  await expect(retry).toBeVisible();await expect(retry).toBeEnabled();
  await expect(status).toHaveText('Payment is confirmed, but your invitation couldn’t be published yet. Retry the same version without paying again.');
  await expect(page.locator('#checkout')).toBeHidden();await expect(permanent).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Download invitation QR',exact:true})).toHaveCount(0);
  await expect(support).toBeVisible();await expect(support).toHaveAccessibleName('Get help with publishing');await expect(support).toHaveAttribute('href','/app/support/');
 };
 await failedPanel();
 // A failed fresh status read must suppress the link until the known paid
 // failure is confirmed again. No automatic request or write to support.
 failStatusRead=true;await page.getByRole('button',{name:'Check publishing status'}).click();
 await expect(support).toBeHidden();await expect(retry).toBeHidden();await expect(status).toContainText('not confirmed');assert.deepEqual(writes,[]);
 await page.getByRole('button',{name:'Check publishing status'}).click();await failedPanel();
 // Explicit user navigation only; existing support page is a generic path with
 // no invitation/order/case identifiers. Do not submit or prefill anything.
 const beforeSupport=await failureReceipts();
 await support.click();await expect(page).toHaveURL(origin+'/app/support/');
 await expect(page.locator('#support-private')).toBeVisible();
 await expect(page.locator('#support-subject')).toHaveValue('');await expect(page.locator('#support-message')).toHaveValue('');
 assert.deepEqual(writes,[]);assert.deepEqual(await caseRows(),[[],[]]);
 assert.deepEqual(await failureReceipts(),beforeSupport);assert.deepEqual(await counts(),financial);
 await page.goBack();await failedPanel();await due();
 const firstRetry=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/publication'&&r.request().method()==='POST');
 await retry.click();assert.equal((await firstRetry).status(),200);
 await failedPanel();assert.deepEqual(writes,[{generation}]);const repeated=await job();assert.equal(repeated.generation,generation);assert.equal(repeated.work_state,'retry');assert.equal(repeated.revision_id,failed.revision_id);
 assert.ok((await json(await app.fetch(origin+'/__fixture/c05-outage'),200)).failedPuts>initialFault.failedPuts);
 const repeatedReceipts=await failureReceipts();assert.equal(repeatedReceipts.length,2);
 assert.deepEqual(repeatedReceipts[0],firstReceipts[0]);verifyReceipt(repeatedReceipts[1],repeated);
 assert.ok(repeatedReceipts[1].attempt>repeatedReceipts[0].attempt);
 assert.deepEqual(await caseRows(),[[],[]]);
 await noGuest();assert.deepEqual(await counts(),financial);
 await json(await post('/__fixture/c05-outage',{enabled:false}),200);await due();
 const secondRetry=page.waitForResponse(r=>new URL(r.url()).pathname===api+'/publication'&&r.request().method()==='POST');
 await retry.click();assert.equal((await secondRetry).status(),200);
 await expect(permanent).toBeVisible({timeout:12000});assert.equal(new URL(await permanent.getAttribute('href'),origin).href,guestUrl);
 await expect(page.locator('#checkout')).toBeHidden();await expect(retry).toHaveCount(0);await expect(support).toBeHidden();
 const done=await job();assert.equal(done.generation,generation);assert.equal(done.revision_id,failed.revision_id);assert.equal(done.work_state,'done');
 assert.deepEqual(writes,[{generation},{generation}]);assert.deepEqual(await counts(),financial);
 assert.deepEqual(await failureReceipts(),repeatedReceipts);assert.deepEqual(await caseRows(),[[],[]]);
 await assert.rejects(db.prepare('UPDATE local_publication_failure_receipts SET recorded_at=recorded_at+1 WHERE invitation_id=? AND generation=? AND attempt=?').bind(created.id,generation,failed.attempts).run(),/immutable/i);
 await assert.rejects(db.prepare('DELETE FROM local_publication_failure_receipts WHERE invitation_id=? AND generation=? AND attempt=?').bind(created.id,generation,failed.attempts).run(),/immutable/i);
 await assert.rejects(db.prepare('INSERT OR REPLACE INTO local_publication_failure_receipts(invitation_id,generation,attempt,failure_category,recorded_at) VALUES(?,?,?,?,?)').bind(created.id,generation,failed.attempts,'other',Date.now()).run(),/immutable/i);
 assert.deepEqual(await failureReceipts(),repeatedReceipts);
 const finalStatus=await publication();assert.equal(finalStatus.liveGeneration,generation);assert.equal(new URL(finalStatus.url,origin).href,guestUrl);
 const live=await guest.fetch(guestUrl);assert.equal(live.status,200);assert.ok(live.headers.get('etag'));assert.match(await live.text(),/Fictional C05 first invitation/);
 const finalGateway=await evidence();assert.equal(finalGateway.creates,gateway.creates);assert.equal(finalGateway.confirmations,gateway.confirmations);
 assert.equal((await db.prepare('SELECT order_id FROM entitlements WHERE invitation_id=?').bind(created.id).first()).order_id,order.orderId);
 assert.equal((await db.prepare('SELECT draft_version FROM invitations WHERE id=?').bind(created.id).first()).draft_version,saved.version);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 console.log('Local fictional paid first publication failure shows generic support link; explicit navigation to existing support page and return creates no case, second failure retains separate immutable sanitized attempt receipt, same-generation success hides link and preserves both receipts and one original charge/entitlement; independent guest 404 until success. Bounded AT-C05 observation only, no real payment/provider/production or formal acceptance.');
});
