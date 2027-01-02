import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createHmac,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {annualTest} from '../workers/application/annual-razorpay-test.mjs';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
import {emptyInvitation} from '../workers/shared/invitations.mjs';

test('website Test checkout binds the owner, publishes only a verified revision and renews once per payment',async t=>{
 const origin='https://shubhavele.life',id=randomUUID(),secret='fictional_site_only',orderPath='/api/site-test/invitations/'+id;
 const bundle=await build({stdin:{contents:`import worker from './deploy/site-test/worker.mjs';export default {fetch(req,env){const request=new Request('https://shubhavele.life'+new URL(req.url).pathname,req);request.headers.set('origin','https://shubhavele.life');return worker.fetch(request,env)}}`,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['worker','workerd'],external:['node:*','cloudflare:*']});
 const orders=new Map();
 let captured=false,version=1;
 const provider=async req=>{
  const u=new URL(req.url);
  assert.equal(u.origin,'https://api.razorpay.com');
  if(req.method==='POST'){
   const data=await req.json();assert.equal(data.amount,199900);
   const order={entity:'order',id:'order_Site'+(orders.size+1),receipt:data.receipt,amount:data.amount,currency:'INR',status:'created',amount_paid:0,amount_due:data.amount};
   orders.set(order.id,order);captured=false;
   return Response.json(order);
  }
  const order=Array.from(orders.values()).at(-1);
  const payment={entity:'payment',id:'pay_Site'+orders.size,order_id:order.id,amount:order.amount,currency:'INR',status:'captured',captured:true,amount_refunded:0,refund_status:null};
  if(u.pathname.endsWith('/payments'))return Response.json({entity:'collection',count:captured?1:0,items:captured?[payment]:[]});
  if(u.pathname.includes('/payments/'))return Response.json(payment);
  return Response.json(captured?{...order,amount_paid:order.amount,amount_due:0,status:'paid'}:order);
 };
 const app=async req=>{
  const owner=req.headers.get('cookie');
  if(req.url.includes('/auth/get-session'))return Response.json({user:{id:owner,emailVerified:true},session:{userId:owner,expiresAt:new Date(Date.now()+60000)}});
  if(owner!=='member')return new Response(null,{status:404});
  return Response.json({id,version,templateId:'naadu',draft:{...emptyInvitation('naadu'),title:'Test ceremony',celebrants:version===1?'Asha and Kiran':'Updated names'}});
 };
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat','fetch_redirect_error'],
  modules:[{type:'ESModule',path:'worker.mjs',contents:bundle.outputFiles[0].text}],bindings:{RAZORPAY_TEST_KEY_ID:'rzp_test_Fictional001',RAZORPAY_TEST_KEY_SECRET:secret,RAZORPAY_TEST_MERCHANT_REF:'fictional'},
  d1Databases:['TEST_DB'],r2Buckets:['TEST_HTML','TEST_MEDIA'],serviceBindings:{CUSTOMER_APP:app},outboundService:provider}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('TEST_DB');
 const sql=execFileSync(process.execPath,['deploy/site-test/schema.mjs'],{encoding:'utf8'});
 await db.batch(sql.trim().split(/;\s*(?=CREATE )/).map(s=>db.prepare(s.trim())));
 const worker=await mf.getWorker();
 const call=(path,input,cookie='member')=>worker.fetch('https://localhost:8788'+path,{method:input?'POST':'GET',headers:{cookie,'Content-Type':'application/json','X-Reviewed-Draft-Version':String(version)},body:input?JSON.stringify(input):undefined});
 const json=async r=>{const res=await r;const value=await res.json();assert.equal(res.status,200,JSON.stringify(value));return value};
 const purchase={hostingOfferKey:annualTest.key,customerPhone:'9999999999'};
 const buy=orderPath+'/orders',status=orderPath+'/publication';
 assert.equal((await call(buy,purchase,'')).status,403);
 const denied=await call(buy,purchase,'other');assert.equal(denied.status,404,await denied.text());
 assert.equal((await call(buy,{...purchase,amount:100})).status,400);
 const first=await json(call(buy,purchase));
 assert.equal(first.amountPaisa,199900);
 assert.equal((await json(call(status))).state,'not-published');
 async function settle(order){
  const path='/api/site-test/orders/'+order.orderId+'/verify-razorpay';
  const callback={razorpay_order_id:order.checkout.providerOrderId,razorpay_payment_id:'pay_Site'+orders.size,razorpay_signature:'0'.repeat(64)};
  assert.equal((await call(path,callback)).status,400);
  captured=true;
  callback.razorpay_signature=createHmac('sha256',secret).update(callback.razorpay_order_id+'|'+callback.razorpay_payment_id).digest('hex');
  assert.equal((await call(path,callback,'other')).status,404);
  assert.equal((await json(call(path,callback))).status,'paid');
  assert.equal((await call(path,callback)).status,400);
  return json(call(status));
 }
 const live=await settle(first);
 assert.equal(live.state,'live');
 const html=await (await call(live.siteTestPath,undefined,'')).text();
 assert.match(html,/Asha and Kiran/);
 assert.equal((await call(buy,purchase)).status,409);
 const renewal={...purchase,renewalOf:first.orderId};
 const second=await json(call(buy,renewal));
 assert.notEqual(first.orderId,second.orderId);
 assert.deepEqual(await json(call(status)),live);
 const renewed=await settle(second);
 assert.equal(renewed.siteTestPath,live.siteTestPath);
 assert.equal(renewed.hostingExpiresAt,addHostingCalendarMonthsIst(live.hostingExpiresAt,12));
 assert.equal((await call(buy,renewal)).status,409);
 assert.equal(renewed.receipts.length,2);
 const qr=orderPath+'/qr';
 assert.equal((await call(qr,undefined,'other')).status,404);
 assert.match(await (await call(qr)).text(),/<svg/);
 version=2;
 const change={action:'publish',tag:renewed.publicationTag};
 assert.equal((await call(status,change,'other')).status,404);
 const edited=await json(call(status,change));
 assert.equal(edited.hostingExpiresAt,renewed.hostingExpiresAt);
 assert.match(await (await call(live.siteTestPath,undefined,'')).text(),/Updated names/);
 assert.equal((await call(status,change)).status,409);
 const hidden=await json(call(status,{action:'withdraw',tag:edited.publicationTag}));
 assert.equal(hidden.state,'unpublished');
 assert.equal((await call(live.siteTestPath,undefined,'')).status,404);
 assert.equal((await call(qr)).status,404);
 const restored=await json(call(status,{action:'publish',tag:hidden.publicationTag}));
 assert.equal(restored.siteTestPath,live.siteTestPath);
 assert.equal(restored.hostingExpiresAt,renewed.hostingExpiresAt);
 assert.equal(orders.size,2);
});
