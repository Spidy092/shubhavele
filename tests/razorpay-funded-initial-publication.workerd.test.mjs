import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {runPublicationJobs,liveKey} from '../workers/application/publication.mjs';
import {readPinnedPaidDraft} from '../workers/application/pinned-revision.mjs';
import {renderInvitationHtml,getInvitationAssetIds} from '../workers/shared/invitations.mjs';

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
 env={...env,PAYMENT_TEST_PROVIDER:selected,...(offerKeyOverride===undefined?{}:{RAZORPAY_TEST_OFFER_KEY:offerKeyOverride}),...(cfConfigured?{CASHFREE_CLIENT_ID:'fictional-cf',CASHFREE_CLIENT_SECRET:'fictional-cf-secret',CASHFREE_MODE:'sandbox'}:{})};
 return (enabled?app:off).fetch(req,env,ctx);
}};
`;
const baseMigrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const ordinarySql=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
test('fictional captured Razorpay TEST order through existing publication pipeline and guest delivery; pending and invalid remain private',{timeout:180000},async t=>{
 const compiled=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],outbound='route-deny-egress';
 const deliverySource=await fs.readFile('workers/delivery/index.mjs','utf8');
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'route-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings,outboundService:outbound,d1Databases:{DB:'route-db'},r2Buckets:{DRAFTS:'route-drafts',PUBLISHED_HTML:'route-live',PUBLIC_ASSETS:'route-assets'}},
  {name:'route-delivery',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:deliverySource}],r2Buckets:{PUBLISHED_HTML:'route-live'},outboundService:outbound},
  {name:outbound,compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',serviceBindings:{DENY(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','route-app'),worker=await mf.getWorker('route-app');
 const bucket=await mf.getR2Bucket('PUBLISHED_HTML','route-app'),delivery=await mf.getWorker('route-delivery');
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
 const owner=await account('funded-owner');
 await control({enabled:true});
 const titles=['Fictional funded publication','Fictional pending publication','Fictional invalid publication'];
 const invitation=[];
 for(let i=0;i<titles.length;i++){
  const inv=await json(call('/api/invitations/claim-local',{templateId:'naadu',localDraftId:'9ccc4a33-1285-46d7-b5d6-cc1ccc50197'+(i+1),expectedOwnerId:owner.id,
   draft:{templateId:'naadu',title:titles[i],celebrants:'Fictional family',sections:[{id:'note',type:'text',enabled:true,title:'Fictional note',text:'Fictional text only'}]}}),201);
  const root='/api/invitations/'+inv.id;
  const order=await json(call(root+'/orders',{customerPhone:'9999999999',hostingOfferKey:offer}));
  const pub=(await one('SELECT public_id FROM invitations WHERE id=?',inv.id)).public_id;
  assert.equal(order.paymentProvider,'razorpay');assert.equal(order.checkout.providerOrderId,'order_fixture'+(i+1));
  invitation.push({inv,root,order,pub,guest:'/i/'+pub+'/'});
 }
 const guest=(x,method='GET',headers={})=>delivery.fetch(origin+x.guest,{method,headers});
 const state=x=>json(call(x.root+'/publication'));
 const verify=(x,proof)=>call('/api/orders/'+x.order.orderId+'/verify-razorpay',proof);
 const noPublic=async x=>{
  const status=await state(x);assert.equal(status.state,'not-published');assert.equal(status.publicPath,null);
  assert.equal((await call(x.root+'/qr')).status,404);
  const r=await guest(x);assert.equal(r.status,404);assert.match(r.headers.get('Cache-Control'),/no-store/);await r.text();
  assert.equal(await bucket.head(liveKey(x.pub)),null);
 };
 assert.equal(await count('payment_orders'),3);
 assert.equal(await count('entitlements'),0);
 for(const x of invitation)await noPublic(x);
 // A valid signature alone is not provider capture. For the invalid third
 // order, even provider reads are not allowed after the bad callback.
 const bad=invitation[2],prior=(await calls()).length;
 assert.equal((await verify(bad,{razorpay_order_id:bad.order.checkout.providerOrderId,razorpay_payment_id:'pay_invalid01',razorpay_signature:'0'.repeat(64)})).status,401);
 assert.equal((await calls()).length,prior);
 assert.equal(await count('publication_jobs'),0);
 const paid=invitation[0],providerId=paid.order.checkout.providerOrderId,paymentId='pay_fixture01';
 await control({capture:providerId});
 const proof={razorpay_order_id:providerId,razorpay_payment_id:paymentId,razorpay_signature:createHmac('sha256',secret).update(providerId+'|'+paymentId).digest('hex')};
 const confirmed=await json(verify(paid,proof));assert.equal(confirmed.status,'paid');assert.equal(confirmed.entitled,true);
 const persisted=await one('SELECT * FROM payment_orders WHERE id=?',paid.order.orderId);
 const revision=await one('SELECT snapshot FROM revisions WHERE id=?',persisted.revision_id);
 const expiry=persisted.paid_at+persisted.hosting_days*86400000;
 assert.equal(persisted.hosting_days,30);assert.equal(persisted.revision_id,paid.order.revisionId);
 const job=await one('SELECT * FROM publication_jobs WHERE invitation_id=?',paid.inv.id);
 assert.equal(job.generation,1);assert.equal(job.work_state,'queued');assert.equal(job.kind,'live');assert.equal(job.revision_id,persisted.revision_id);assert.equal(job.expires_at,expiry);assert.equal(job.request_key,'purchase:'+paid.order.orderId);
 assert.equal(await count('publication_jobs'),1);assert.equal(await count('publication_live'),0);assert.equal(await count('entitlements'),1);assert.equal(await count('payment_captures'),1);
 const queued=await state(paid);assert.equal(queued.state,'not-published');assert.equal(queued.entitled,true);assert.equal(queued.publicPath,null);assert.equal(queued.pending.generation,1);
 assert.equal((await call(paid.root+'/qr')).status,404);assert.equal((await guest(paid)).status,404);
 // Existing processor and actual pinned-paid renderer, restricted to the
 // fixture's text-only content. No app scheduler, media reads, or live target.
 const renderings=[],env={DB:db,PUBLISHED_HTML:bucket};
 const render=async args=>{
  const draft=await readPinnedPaidDraft(env,args);
  assert.deepEqual(getInvitationAssetIds(draft),[]);
  assert.equal(args.revisionId,persisted.revision_id);
  assert.deepEqual(draft,JSON.parse(revision.snapshot));
  renderings.push(args.revisionId);
  return renderInvitationHtml(draft,{mediaUrl:()=>{throw Error('fixture refuses media')}});
 };
 const beforeWorker=(await calls()).length;
 assert.deepEqual(await runPublicationJobs(env,{limit:3,render}),{done:1});
 assert.deepEqual(renderings,[persisted.revision_id]);assert.equal((await calls()).length,beforeWorker);
 const live=await one('SELECT * FROM publication_live WHERE invitation_id=?',paid.inv.id);
 assert.equal(live.public_id,paid.pub);assert.equal(live.generation,1);assert.equal(live.revision_id,persisted.revision_id);assert.equal(live.expires_at,expiry);
 const done=await one('SELECT * FROM publication_jobs WHERE invitation_id=?',paid.inv.id);
 assert.equal(done.work_state,'done');assert.equal(done.expires_at,expiry);
 const object=await bucket.head(liveKey(paid.pub));
 assert.equal(object.customMetadata.expiresAt,String(expiry));assert.equal(object.customMetadata.revisionId,persisted.revision_id);assert.equal(object.customMetadata.generation,'1');
 const visible=await state(paid);assert.equal(visible.state,'live');assert.equal(visible.publicPath,paid.guest);assert.equal(visible.hostingExpiresAt,expiry);assert.equal(visible.liveGeneration,1);assert.equal(visible.pending,null);
 const qr=await call(paid.root+'/qr');assert.equal(qr.status,200);assert.match(qr.headers.get('Content-Type'),/image\/svg\+xml/);assert.match(qr.headers.get('Cache-Control'),/no-store/);
 assert.match(await qr.text(),/<svg/);
 const delivered=await guest(paid);assert.equal(delivered.status,200);assert.match(delivered.headers.get('Cache-Control'),/must-revalidate/);assert.ok(delivered.headers.get('ETag'));
 const bytes=await delivered.text();assert.ok(bytes.includes(titles[0]));assert.ok(bytes.includes('Fictional text only'));assert.ok(!bytes.includes(titles[1])&&!bytes.includes(titles[2]));
 assert.equal((await guest(paid,'HEAD')).status,200);assert.equal((await guest(paid,'GET',{'If-None-Match':delivered.headers.get('ETag')})).status,304);
 assert.deepEqual(await runPublicationJobs(env,{limit:3,render}),{});
 assert.deepEqual(renderings,[persisted.revision_id]);assert.deepEqual(await one('SELECT * FROM publication_live WHERE invitation_id=?',paid.inv.id),live);
 assert.equal((await (await guest(paid)).text()),bytes);
 for(const x of invitation.slice(1)){await noPublic(x);assert.equal((await state(x)).entitled,false);}
 assert.equal(await count('payment_orders'),3);assert.equal(await count('entitlements'),1);assert.equal(await count('publication_jobs'),1);assert.equal(await count('publication_live'),1);
 assert.equal((await calls()).filter(x=>x.method==='POST').length,3);
 assert.deepEqual(await (await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(outgoing,[]);
});
