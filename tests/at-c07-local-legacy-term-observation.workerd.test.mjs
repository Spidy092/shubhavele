import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// AT-C07 diagnostic: current explicitly configured legacy sold-day fixture, NOT approved calendar commencement.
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
 if(new URL(req.url).pathname==='/__fixture/run-publication-fail-first'&&req.method==='POST'){
  const storage=env.PUBLISHED_HTML;
  const PUBLISHED_HTML={head:storage.head.bind(storage),get:storage.get.bind(storage),
   async put(key,value,options){if(key.startsWith('live/'))throw new Error('Fictional first live write fault');return storage.put(key,value,options);}};
  return fixture.fetch(new Request(env.APP_ORIGIN+'/__fixture/run-publication',{method:'POST'}),{...env,PUBLISHED_HTML},ctx);
 }
 return fixture.fetch(req,env,ctx);
}};`;

test('AT-C07 current native legacy paid-at term starts before first successful publication and is not calendar activation',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  CASHFREE_MODE:'sandbox',CASHFREE_CLIENT_ID:'local-checkout-fixture',CASHFREE_CLIENT_SECRET:'local-checkout-fixture-secret',
  PAYMENT_PRICE_PAISA:'12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-c07-legacy',days:14}),PUBLIC_ASSET_ORIGIN:'https://assets.example.test',TEST_GATEWAY_ORIGIN:'https://gateway.fixture.invalid'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];let runtime;
 t.after(async()=>{await runtime?.dispose();assert.deepEqual(outbound,[]);});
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
 const email='fictional-c07-owner@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional C07 owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const login=await post('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
 const cookie=login.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await login.body?.cancel();
 const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
 const titleA='Fictional first published term',titleB='Fictional later republished term';
 const save=(version,draft)=>app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version,draft})}).then(r=>json(r,200));
 const saved=await save(created.version,{...created.draft,title:titleA});
 const orderRow=async id=>db.prepare('SELECT * FROM payment_orders WHERE id=?').bind(id).first();
 const jobs=async()=> (await db.prepare('SELECT * FROM publication_jobs WHERE invitation_id=? ORDER BY generation').bind(created.id).all()).results;
 const live=()=>db.prepare('SELECT * FROM publication_live WHERE invitation_id=?').bind(created.id).first();
 const rights=async()=> (await db.prepare('SELECT * FROM entitlements WHERE invitation_id=?').bind(created.id).all()).results;
 const captures=async()=> (await db.prepare('SELECT * FROM payment_captures WHERE order_id=(SELECT id FROM payment_orders WHERE invitation_id=?)').bind(created.id).all()).results;
 const evidence=()=>app.fetch(origin+'/__fixture/evidence').then(r=>json(r,200));
 const publicId=(await db.prepare('SELECT public_id FROM invitations WHERE id=?').bind(created.id).first()).public_id,guestURL=origin+'/i/'+publicId+'/';
 const noGuest=async()=>{const r=await guest.fetch(guestURL);assert.equal(r.status,404);await r.body?.cancel();};
 assert.deepEqual(await jobs(),[]);assert.deepEqual(await rights(),[]);await noGuest();
 // Exact earlier supported explicit legacy fixed-days offer, NOT a new calendar
 // offer or actual price configuration. No attempt to reinterpret this order.
 const order=await json(await post(api+'/orders',{customerPhone:'9000000000',hostingOfferKey:'test-c07-legacy.14.INR.12345'},cookie),200);
 const pre=await orderRow(order.orderId);assert.equal(pre.hosting_days,14);assert.equal(pre.paid_at,null);assert.deepEqual(await jobs(),[]);assert.deepEqual(await rights(),[]);
 const paid=await post('/__fixture/pay-owned-local-order',{session:order.paymentSessionId});assert.equal(paid.status,303);await paid.body?.cancel();
 const confirmed=await json(await post('/api/orders/'+order.orderId,{},cookie),200);assert.equal(confirmed.entitled,true);
 const paidRow=await orderRow(order.orderId),rightsBefore=await rights(),capturesBefore=await captures();
 assert.equal(paidRow.state,'paid');assert.ok(Number.isSafeInteger(paidRow.paid_at));assert.equal(rightsBefore.length,1);assert.equal(capturesBefore.length,1);
 const legacyCutoff=paidRow.paid_at+14*86400000,initial=(await jobs())[0];
 assert.equal(initial.generation,1);assert.equal(initial.expires_at,legacyCutoff);assert.equal(initial.work_state,'queued');assert.equal(await live(),null);await noGuest();
 // Actual pending job already carries paid_at-based expiry before first
 // visibility. This is the exact known legacy behavior, not acceptance.
 await new Promise(r=>setTimeout(r,30));
 await json(await post('/__fixture/run-publication-fail-first',{}),200);
 const failed=(await jobs())[0];assert.equal(failed.work_state,'retry');assert.equal(failed.attempts,1);assert.equal(failed.expires_at,legacyCutoff);assert.equal(await live(),null);await noGuest();
 assert.deepEqual(await rights(),rightsBefore);assert.deepEqual(await captures(),capturesBefore);assert.deepEqual(await orderRow(order.orderId),paidRow);
 await db.prepare("UPDATE publication_jobs SET next_attempt_at=0 WHERE invitation_id=? AND generation=1 AND work_state='retry'").bind(created.id).run();
 const retried=await json(await post(api+'/publication',{generation:1},cookie),200);assert.ok(retried.url);
 const first=await live();assert.equal(first.generation,1);assert.equal(first.kind,'live');assert.equal(first.expires_at,legacyCutoff);assert.ok(first.observed_at>paidRow.paid_at);
 const firstGuest=await guest.fetch(guestURL);assert.equal(firstGuest.status,200);const firstTag=firstGuest.headers.get('etag');assert.ok(firstTag);assert.ok((await firstGuest.text()).includes(titleA));
 const shown=(await jobs())[0];assert.equal(shown.work_state,'done');assert.equal(shown.expires_at,legacyCutoff);
 // Native current record still uses the earlier capture clock, not first
 // successful visible publication; never infer actual first visibility from
 // mutable latest observation or pretend its timestamp is a durable receipt.
 assert.notEqual(first.expires_at,first.observed_at+14*86400000);
 const beforeRepublish=await evidence();
 const edited=await save(saved.version,{...saved.draft,title:titleB});assert.equal(edited.version,saved.version+1);
 const oldGuest=await guest.fetch(guestURL);assert.equal(oldGuest.headers.get('etag'),firstTag);await oldGuest.body?.cancel();
 await json(await post(api+'/publish',{idempotencyKey:'fictional-c07-legacy-republish'},cookie),202);
 const queued=(await jobs()).at(-1);assert.equal(queued.generation,2);assert.equal(queued.expires_at,legacyCutoff);
 await json(await post('/__fixture/run-publication',{}),200);
 const second=await live();assert.equal(second.generation,2);assert.equal(second.public_id,first.public_id);assert.equal(second.expires_at,legacyCutoff);assert.ok(second.observed_at>=first.observed_at);
 const secondGuest=await guest.fetch(guestURL);assert.equal(secondGuest.status,200);assert.notEqual(secondGuest.headers.get('etag'),firstTag);assert.ok((await secondGuest.text()).includes(titleB));
 assert.deepEqual((await jobs()).map(j=>[j.generation,j.work_state,j.expires_at]),[[1,'done',legacyCutoff],[2,'done',legacyCutoff]]);
 assert.deepEqual(await rights(),rightsBefore);assert.deepEqual(await captures(),capturesBefore);assert.deepEqual(await orderRow(order.orderId),paidRow);assert.deepEqual(await evidence(),beforeRepublish);assert.equal(beforeRepublish.creates,1);assert.equal(beforeRepublish.confirmations,1);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders WHERE invitation_id=?').bind(created.id).first()).n,1);
 t.diagnostic('AT-C07 actual legacy native: one synthetic paid entitlement before visibility, first R2 promotion failed then exact retry and same-link republish, one order/capture/entitlement and unchanged cutoff; cutoff already set at paid_at + 14 fixed days before first success. Approved calendar first-success term is NOT mounted or accepted.');
});
