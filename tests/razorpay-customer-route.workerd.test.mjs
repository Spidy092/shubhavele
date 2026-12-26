import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Actual local app createApp and captured-verification fictional accounts.
// The test-only wrapper neither exists in the app nor invokes real provider
// network. Every provider response is synthetic, and all outbound is denied.
const origin='https://localhost:8788',secret='fictional_route_key_only',offer='test-route.30.INR.12345';
const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
 BETTER_AUTH_SECRET:'fictional-route-auth-secret-more-than-thirty-two',AUTH_EMAIL_OUTBOX_KEY:'fictional-route-outbox-more-than-thirty-two',
 PAYMENT_PRICE_PAISA:'12345',TEST_HOSTING_OFFER:JSON.stringify({version:'test-route',days:30}),
 PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',RAZORPAY_TEST_OFFER_KEY:offer,
 RAZORPAY_TEST_MERCHANT_REF:'fictional-route-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_FictionalRoute01',RAZORPAY_TEST_KEY_SECRET:secret,
 MAX_UPLOAD_BYTES:'1048576',MAX_IMAGE_DIMENSION:'2048',MAX_IMAGES_PER_INVITATION:'8',PUBLIC_ASSET_ORIGIN:'https://assets.example.test'};
const code=`
import {createApp} from './workers/application/index.mjs';
const orders=new Map(),payments=new Map(),cfOrders=new Map(),calls=[];
let formalEnabled=false,navigationEnabled=false;
let enabled=false,selected='razorpay',cfConfigured=false,next=0,offerKeyOverride;
const collection=items=>({entity:'collection',count:items.length,items});
const fetcher=async(url,options)=>{
 const u=new URL(url);
 if(u.origin!=='https://api.razorpay.com'||options.redirect!=='error')throw Error('fixture denied');
 calls.push({provider:'rz',method:options.method,path:u.pathname+u.search});
 if(u.pathname==='/v1/orders'&&options.method==='POST'){
  const x=JSON.parse(options.body);
  if(x.amount!==12345||x.currency!=='INR'||x.partial_payment!==false||typeof x.receipt!=='string')throw Error('fixture unexpected quote');
  if([...orders.values()].some(o=>o.receipt===x.receipt))return Response.json({}, {status:400});
  const row={entity:'order',id:'order_fixture'+(++next),receipt:x.receipt,amount:x.amount,currency:'INR',amount_paid:0,amount_due:x.amount,status:'created'};
  orders.set(row.id,row);return Response.json(row);
 }
 if(u.pathname==='/v1/orders'&&options.method==='GET')return Response.json(collection([...orders.values()].filter(o=>o.receipt===u.searchParams.get('receipt'))));
 const parts=u.pathname.split('/');
 if(parts[2]==='orders'){
  const row=orders.get(parts[3]);if(!row)return Response.json({}, {status:404});
  return Response.json(parts[4]==='payments'?collection([...payments.values()].filter(p=>p.order_id===row.id)):row);
 }
 if(parts[2]==='payments')return payments.has(parts[3])?Response.json(payments.get(parts[3])):Response.json({}, {status:404});
 throw Error('unexpected fixture request');
};
globalThis.fetch=async(url,options)=>{
 const u=new URL(url);if(u.origin!=='https://sandbox.cashfree.com')throw Error('no outbound in route fixture');
 calls.push({provider:'cf',method:options.method,path:u.pathname});
 if(u.pathname==='/pg/orders'&&options.method==='POST'){
  const x=JSON.parse(options.body),row={order_id:x.order_id,order_amount:x.order_amount,order_currency:x.order_currency,cf_order_id:123,payment_session_id:'fictional-cf-session',order_status:'ACTIVE'};
  cfOrders.set(row.order_id,row);return Response.json(row);
 }
 const id=u.pathname.split('/')[3],row=cfOrders.get(id);
 if(!row)return Response.json({}, {status:404});
 return Response.json(u.pathname.endsWith('/payments')?[]:row);
};
const app=createApp({razorpayTestFetcher:fetcher}),off=createApp();
export default {fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.pathname==='/__fixture/evidence')return Response.json(calls);
 if(u.pathname==='/__fixture/control'&&req.method==='POST')return (async()=>{
  const x=await req.json();
  if(typeof x.enabled==='boolean')enabled=x.enabled;
  if(typeof x.formalEnabled==='boolean')formalEnabled=x.formalEnabled;
  if(typeof x.navigationEnabled==='boolean')navigationEnabled=x.navigationEnabled;
  if(typeof x.selected==='string')selected=x.selected;
  if(typeof x.cfConfigured==='boolean')cfConfigured=x.cfConfigured;
  if(typeof x.offerKey==='string')offerKeyOverride=x.offerKey;
  if(x.attempted||x.capture){
   const id=x.attempted||x.capture,row=orders.get(id);if(!row)throw Error('fixture unknown order');
   const pay={entity:'payment',id:'pay_fixture01',order_id:id,amount:row.amount,currency:'INR',status:x.capture?'captured':'authorized',captured:Boolean(x.capture),amount_refunded:0,refund_status:null};
   Object.assign(row,x.capture?{status:'paid',amount_paid:row.amount,amount_due:0}:{status:'attempted'});payments.set(pay.id,pay);
  }
  return Response.json({ok:true});
 })();
 env={...env,...(formalEnabled?{INVITATION_FORMAL_NAADU_RELEASE:JSON.stringify({version:8,approvalRef:'fictional-formal-test',effectiveAt:1,templates:['naadu']})}:{}),...(navigationEnabled?{INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fictional-navigation-test',effectiveAt:1,templates:['classic-ivory']})}:{}),PAYMENT_TEST_PROVIDER:selected,...(offerKeyOverride===undefined?{}:{RAZORPAY_TEST_OFFER_KEY:offerKeyOverride}),...(cfConfigured?{CASHFREE_CLIENT_ID:'fictional-cf',CASHFREE_CLIENT_SECRET:'fictional-cf-secret',CASHFREE_MODE:'sandbox'}:{})};
 return (enabled?app:off).fetch(req,env,ctx);
}};
`;
const baseMigrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const ordinarySql=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
test('actual isolated application routes: TEST readiness, owner and pin, uncertain hold, callback and same original provider; legacy unchanged',{timeout:180000},async t=>{
 const compiled=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],outbound='route-deny-egress';
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'route-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings,outboundService:outbound,d1Databases:{DB:'route-db'},r2Buckets:{DRAFTS:'route-drafts',PUBLISHED_HTML:'route-live',PUBLIC_ASSETS:'route-assets'}},
  {name:outbound,compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',serviceBindings:{DENY(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','route-app'),worker=await mf.getWorker('route-app');
 for(const path of baseMigrations)await db.batch(ordinarySql(await fs.readFile('workers/application/migrations/'+path,'utf8')).map(x=>db.prepare(x)));
 for(const optional of ['formal-invitation-review','razorpay-test']){
  const migration=(await fs.readFile('workers/application/optional-migrations/'+optional+'/0001.sql','utf8')).split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
  await db.batch(migration.map(x=>db.prepare(x)));
 }
 let cookie='';
 const call=(path,data,options={})=>worker.fetch((options.requestOrigin??origin)+path,{method:options.method??(data===undefined?'GET':'POST'),headers:{...(options.cookie??cookie?{Cookie:options.cookie??cookie}:{}),...(data===undefined?{}:{Origin:options.origin??origin,'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)}),redirect:'manual'});
 const control=async x=>assert.equal((await call('/__fixture/control',x)).status,200);
 const calls=async()=>(await call('/__fixture/evidence')).json();
 const one=async(q,...a)=>db.prepare(q).bind(...a).first();
 const count=async table=>(await one('SELECT count(*) AS n FROM '+table)).n;
 const json=async(p,status=200)=>{const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json();};
 const account=async(tag)=>{
  cookie='';const email='fictional-'+tag+'@example.test',password='Fictional route passphrase '+tag;
  await json(call('/api/auth/sign-up/email',{name:'Fictional '+tag,email,password}));
  const row=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  assert.ok(row);const mail=await readAuthEmail(bindings,row);assert.equal(mail.email,email);
  const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([200,302,303].includes(verified.status));
  const login=await call('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
  cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');assert.ok(cookie);
  const user=(await json(call('/api/auth/get-session'))).user;assert.equal(user.emailVerified,true);return {id:user.id,cookie};
 };
 const owner=await account('route-owner');
 const create=async localDraftId=>json(call('/api/invitations/claim-local',{templateId:'naadu',localDraftId,expectedOwnerId:owner.id,
  draft:{templateId:'naadu',title:'Fictional route invitation',celebrants:'Fictional family',sections:[{id:'note',type:'text',enabled:true,title:'Fictional note',text:'Fictional text'}]}}),201);
 const inv=await create('9ccc4a33-1285-46d7-b5d6-cc1ccc501971'),path='/api/invitations/'+inv.id+'/orders';
 const request={customerPhone:'9999999999',hostingOfferKey:offer};
 assert.equal(Object.hasOwn(inv.draft,'_versions'),false);
 // Same code without injected transport cannot enable Razorpay checkout.
 let catalogue=await json(call('/api/templates'));assert.equal(catalogue.checkoutEnabled,false);assert.equal(catalogue.paymentCheckEnabled,false);
 assert.equal((await call(path,request)).status,503);assert.equal(await count('payment_orders'),0);assert.equal((await calls()).length,0);
 await control({enabled:true});catalogue=await json(call('/api/templates'));assert.equal(catalogue.checkoutEnabled,true);assert.equal(catalogue.sandboxPrice.amountPaisa,12345);assert.equal(catalogue.sandboxPrice.currency,'INR');assert.equal(catalogue.hostingOffer.key,offer);
 for(const bad of [{...request,amountPaisa:999},{...request,paymentProvider:'cashfree_sandbox'}]){assert.equal((await call(path,bad)).status,400)}
 assert.equal((await call(path,{...request,hostingOfferKey:'wrong'})).status,409);
 assert.equal((await call(path,request,{origin:'https://wrong.example.invalid'})).status,403);
 assert.equal(await count('payment_orders'),0);assert.equal((await calls()).length,0);
 const created=await json(call(path,request));assert.equal(created.paymentProvider,'razorpay');assert.equal(created.paymentMode,'test');
 assert.equal(created.amountPaisa,12345);assert.equal(created.currency,'INR');assert.equal(created.paymentSessionId,null);
 assert.equal(created.checkout.amountPaisa,12345);assert.equal(created.checkout.providerOrderId,'order_fixture1');
 assert.deepEqual(JSON.parse((await one('SELECT snapshot FROM revisions WHERE id=?',created.revisionId)).snapshot)._versions,{schema:1,template:1,renderer:1});
 const id=created.orderId,verify='/api/orders/'+id+'/verify-razorpay',statusPath='/api/orders/'+id;
 const paymentId='pay_fixture01',candidate={razorpay_order_id:'order_fixture1',razorpay_payment_id:paymentId,razorpay_signature:'a'.repeat(64)};
 const signed={...candidate,razorpay_signature:createHmac('sha256',secret).update(candidate.razorpay_order_id+'|'+paymentId).digest('hex')};
 assert.equal(await count('payment_orders'),1);assert.equal(await count('entitlements'),0);
 const initialStatus=await json(call(statusPath));assert.equal(initialStatus.orderId,id);assert.ok(initialStatus.checkout==null);
 // A different actual request URL is not the configured local TEST origin,
 // even when the mutation's claimed Origin header still matches APP_ORIGIN.
 // No provider call or new frozen revision/order may occur on that host.
 const wrongActual={requestOrigin:'https://localhost:8790'};
 const beforeWrong=await calls(),beforeWrongRevisions=await count('revisions');
 const wrongCatalogue=await json(call('/api/templates',undefined,wrongActual));
 const wrongCreate=await call(path,request,wrongActual);
 const wrongVerify=await call(verify,signed,wrongActual);
 assert.deepEqual({checkout:wrongCatalogue.checkoutEnabled,recovery:wrongCatalogue.paymentCheckEnabled,price:wrongCatalogue.sandboxPrice,offer:Object.hasOwn(wrongCatalogue,'hostingOffer'),create:wrongCreate.status,verify:wrongVerify.status,providerCalls:(await calls()).length-beforeWrong.length,orders:await count('payment_orders'),revisions:await count('revisions')},{checkout:false,recovery:false,price:null,offer:false,create:401,verify:401,providerCalls:0,orders:1,revisions:beforeWrongRevisions});

 const other=await account('route-other');cookie=other.cookie;
 const beforeBad=(await calls()).length;
 assert.equal((await call(verify,signed)).status,404);assert.equal((await call(statusPath)).status,404);
 cookie='';assert.equal((await call(verify,signed)).status,401);cookie=owner.cookie;
 assert.equal((await call(verify,signed,{origin:'https://wrong.example.invalid'})).status,403);
 assert.equal((await call(verify+'?extra=1',signed)).status,404);
 assert.equal((await call(verify,{...signed,amountPaisa:12345})).status,400);
 assert.equal((await call(verify,candidate)).status,401);
 assert.equal((await calls()).length,beforeBad);assert.equal(await count('entitlements'),0);
 // Retirement/current-offer mismatch blocks NEW checkout, not the original
 // exact stored-provider recovery. No new price or offer is advertised.
 await control({offerKey:'fictional-retired-offer'});
 catalogue=await json(call('/api/templates'));assert.equal(catalogue.checkoutEnabled,false);assert.equal(catalogue.sandboxPrice,null);assert.equal(catalogue.resumeOnly,true);assert.equal(catalogue.paymentCheckEnabled,true);assert.equal(Object.hasOwn(catalogue,'hostingOffer'),false);
 const retiredResume=await json(call(path,{customerPhone:'',resumeOrderId:id}));assert.equal(retiredResume.orderId,id);assert.equal(retiredResume.checkout.providerOrderId,'order_fixture1');
 // Changing the preferred NEW provider does not alter a persisted original.
 await control({selected:'cashfree_sandbox',offerKey:offer});
 catalogue=await json(call('/api/templates'));assert.equal(catalogue.checkoutEnabled,false);assert.equal(catalogue.resumeOnly,true);assert.equal(catalogue.paymentCheckEnabled,true);assert.equal(catalogue.sandboxPrice,null);assert.equal(Object.hasOwn(catalogue,'hostingOffer'),false);
 const resumed=await json(call(path,{customerPhone:'',resumeOrderId:id}));assert.equal(resumed.orderId,id);assert.equal(resumed.paymentProvider,'razorpay');assert.equal(resumed.checkout.providerOrderId,'order_fixture1');
 assert.equal((await calls()).filter(c=>c.method==='POST').length,1);
 // Advance only the disposable fixture's provider-check clock, then test the
 // actual existing explicit status POST and its one-order cooldown fence.
 await db.prepare('UPDATE payment_orders SET last_checked_at=0 WHERE id=?').bind(id).run();
 const checked=await json(call(statusPath,{}));assert.equal(checked.orderId,id);assert.equal(checked.paymentProvider,'razorpay');assert.ok(checked.checkout==null);
 const afterCheck=(await calls()).length;assert.equal((await call(statusPath,{})).status,429);assert.equal((await calls()).length,afterCheck);
 await control({attempted:'order_fixture1'});
 assert.equal((await call(path,{customerPhone:'',resumeOrderId:id})).status,503);
 const held=await json(call(statusPath));assert.equal(held.status,'paid_pending');assert.ok(held.checkout==null);assert.equal(await count('entitlements'),0);
 assert.equal((await calls()).filter(c=>c.method==='POST').length,1);
 // Only a separately signed exact callback and independently fetched synthetic
 // full capture can settle the single shared canonical order/entitlement.
 await control({capture:'order_fixture1'});
 const paid=await json(call(verify,signed));assert.equal(paid.status,'paid');assert.equal(paid.entitled,true);assert.equal(paid.entitlementOrderId,id);assert.ok(paid.checkout==null);
 assert.equal(await count('payment_orders'),1);assert.equal(await count('payment_captures'),1);assert.equal(await count('entitlements'),1);assert.equal(await count('publication_jobs'),1);
 const afterPaid=(await calls()).length;assert.equal((await call(verify,signed)).status,401);assert.equal((await calls()).length,afterPaid);
 const stored=await one('SELECT provider,amount_paisa,currency,revision_id FROM payment_orders WHERE id=?',id);
 assert.deepEqual(stored,{provider:'razorpay',amount_paisa:12345,currency:'INR',revision_id:created.revisionId});
 // A fresh legacy Cashfree order still uses its old wrapper and transport;
 // an explicit unknown provider cannot fall through even with CF configured.
 await control({cfConfigured:true,selected:'unknown-provider'});
 const second=await create('9ccc4a33-1285-46d7-b5d6-cc1ccc501972'),secondPath='/api/invitations/'+second.id+'/orders';
 assert.equal((await call(secondPath,request)).status,503);
 await control({selected:'cashfree_sandbox'});
 const legacy=await json(call(secondPath,request));assert.equal(legacy.paymentMode,'sandbox');assert.equal(legacy.paymentSessionId,'fictional-cf-session');assert.ok(legacy.checkout==null);
 const legacyId=legacy.orderId;
 await db.prepare('UPDATE payment_orders SET last_checked_at=0 WHERE id=?').bind(legacyId).run();
 const lStatus=await json(call('/api/orders/'+legacyId,{}));assert.equal(lStatus.orderId,legacyId);assert.equal(lStatus.status,'active');
 const evidence=await calls();
 assert.equal(evidence.filter(x=>x.provider==='rz'&&x.method==='POST').length,1);
 assert.equal(evidence.filter(x=>x.provider==='cf'&&x.method==='POST').length,1);
 assert.ok(evidence.some(x=>x.provider==='cf'&&x.method==='GET'));
 assert.equal(await count('entitlements'),1);assert.deepEqual(outgoing,[]);
 // Coexisting navigation V4 uses its own immutable compatible pin, even
 // after the creation release is disabled. Never infer from current draft.
 await control({selected:'razorpay',navigationEnabled:true});
 const v4=await json(call('/api/invitations',{templateId:'classic-ivory'}),201);
 assert.deepEqual(v4.draft._versions,{schema:1,template:4,renderer:4});
 const v4Path='/api/invitations/'+v4.id;
 await json(call(v4Path,{version:v4.version,draft:{...v4.draft,title:'Fictional V4 invitation'}},{method:'PUT'}));
 const v4Order=await json(call(v4Path+'/orders',request));
 assert.equal(v4Order.checkout.providerOrderId,'order_fixture2');
 assert.deepEqual(JSON.parse((await one('SELECT snapshot FROM revisions WHERE id=?',v4Order.revisionId)).snapshot)._versions,{schema:1,template:4,renderer:4});
 await control({navigationEnabled:false,formalEnabled:true});
 const recoveredV4=await json(call(v4Path+'/orders',{customerPhone:'',resumeOrderId:v4Order.orderId}));
 assert.equal(recoveredV4.checkout.providerOrderId,'order_fixture2');
 await db.prepare('UPDATE payment_orders SET last_checked_at=0 WHERE id=?').bind(v4Order.orderId).run();
 assert.equal((await json(call('/api/orders/'+v4Order.orderId,{}))).status,'active');
 // The globally available fixture quote is not a release for formal V8.
 const formal=await json(call('/api/invitations',{templateId:'naadu'}),201),formalPath='/api/invitations/'+formal.id;
 assert.deepEqual(formal.draft._versions,{schema:2,template:8,renderer:8});
 assert.equal((await json(call('/api/templates'))).checkoutEnabled,true);
 assert.deepEqual(await json(call(formalPath+'/formal-review?draftVersion='+formal.version)),{state:'not-required',draftVersion:formal.version});
 const preview=await call('/preview/'+formal.id);assert.equal(preview.status,200);await preview.text();
 const beforeFormal=await calls(),formalCounts=await Promise.all(['payment_orders','revisions','preview_grants','entitlements','publication_jobs'].map(count));
 for(const action of ['orders','previews','publish','publication']){
  const result=await json(call(formalPath+'/'+action,action==='orders'?request:{}),409);assert.equal(result.error,'formal_external_action_unavailable');
 }
 assert.deepEqual(await calls(),beforeFormal);
 assert.deepEqual(await Promise.all(['payment_orders','revisions','preview_grants','entitlements','publication_jobs'].map(count)),formalCounts);
 // Hypothetical impossible immutable order metadata, inserted only in this
 // disposable DB. Current mutable drafts are legacy; the pinned revision
 // alone determines the mutation hold. No fictional external order exists.
 await control({formalEnabled:false});
 for(const [n,snapshot] of [[3,formal.draft],[4,{...inv.draft,_versions:{schema:1,template:999,renderer:999}}],[5,inv.draft],[6,v4.draft]]){
  const current=await create('9ccc4a33-1285-46d7-b5d6-cc1ccc50197'+n);
  const orderId='shv_'+String(n).repeat(32),revisionId='fictional-incompatible-revision-'+n,providerId='order_impossible'+n,ts=Date.now();
  await db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)').bind(revisionId,current.id,current.version,JSON.stringify(snapshot),ts).run();
  await db.prepare(`INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,provider_order_id,created_at,expires_at,hosting_offer,hosting_days,provider_mode,merchant_ref,provider_receipt,payer_subject) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(orderId,current.id,revisionId,12345,'INR','razorpay','fictional-impossible-'+n,'active',providerId,ts,ts+600000,offer,30,'test','fictional-route-merchant','fictional-impossible-'+n,owner.id).run();
  const path='/api/orders/'+orderId,before=await calls(),row=await one('SELECT * FROM payment_orders WHERE id=?',orderId);
  const read=await json(call(path));assert.equal(read.orderId,orderId);assert.equal(read.status,'active');assert.equal(read.resumeBlocked,true);assert.ok(read.checkout==null);
  const callback={razorpay_order_id:providerId,razorpay_payment_id:'pay_impossible'+n,razorpay_signature:createHmac('sha256',secret).update(providerId+'|pay_impossible'+n).digest('hex')};
  for(const [endpoint,body] of [[path,{}],[path+'/verify-razorpay',callback],['/api/invitations/'+current.id+'/orders',{customerPhone:'',resumeOrderId:orderId}]]){
   assert.deepEqual(await json(call(endpoint,body),409),{error:'payment_revision_unavailable'});
  }
  assert.deepEqual(await calls(),before);assert.deepEqual(await one('SELECT * FROM payment_orders WHERE id=?',orderId),row);
  assert.equal(await one('SELECT * FROM reconciliation_cooldowns WHERE order_id=?',orderId),null);
 }
 assert.equal(await count('entitlements'),1);assert.equal(await count('payment_captures'),1);assert.equal(await count('publication_jobs'),1);assert.deepEqual(outgoing,[]);
});
