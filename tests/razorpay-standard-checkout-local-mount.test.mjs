import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {createHmac} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {get} from 'node:https';
import {localBindings,createProviderService,createLocalMount,fixtureEmail,origin,loopbackOrigin} from '../tools/rehearsal/razorpay-standard-checkout-local-mount.mjs';
import {annualTest} from '../workers/application/annual-razorpay-test.mjs';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
const inputs={RAZORPAY_TEST_MERCHANT_REF:'fictional-mount-merchant',RAZORPAY_TEST_KEY_ID:'rzp_test_FictionalMount',
 RAZORPAY_TEST_KEY_SECRET:'fictional_mount_not_a_real_secret',PAYMENT_PRICE_PAISA:'12345',
 TEST_HOSTING_OFFER:'{"version":"test-mount","days":30}',RAZORPAY_TEST_OFFER_KEY:'test-mount.30.INR.12345'};
const baseline=inputs;
const quote=12345,receipt='fictional-receipt';
const auth='Basic '+Buffer.from(inputs.RAZORPAY_TEST_KEY_ID+':'+inputs.RAZORPAY_TEST_KEY_SECRET).toString('base64');
const base='https://api.razorpay.com/v1/';
const call=(url,method='GET',body,authorization=auth)=>new Request(url,{method,headers:{Authorization:authorization,Cookie:'local-only-fictional'},...(body?{body:JSON.stringify(body)}:{})});
test('provider boundary refuses everything except pinned TEST and exact official operations',async()=>{
 const bindings=localBindings(inputs),seen=[];
 const service=createProviderService(bindings,async(url,opts)=>{seen.push({url,opts});return Response.json({ok:true})});
 const body={amount:quote,currency:'INR',receipt,partial_payment:false};
 assert.equal((await service(call(base+'orders','POST',body))).status,200);
 for(const path of ['orders?receipt='+receipt+'&count=100&skip=0','orders/order_Fictional','orders/order_Fictional/payments','payments/pay_Fictional'])
  assert.equal((await service(call(base+path))).status,200);
 assert.equal(seen.length,5);
 for(const request of [
  call('https://other.example.test/v1/orders','POST',body),
  call(base+'orders','POST',{...body,amount:999}),
  call(base+'orders','POST',{...body,currency:'USD'}),
  call(base+'orders','POST',{...body,partial_payment:true}),
  call(base+'orders','POST',body,'Basic wrong'),
  call(base+'orders?receipt='+receipt+'&count=100&skip=0&extra=1'),
  call(base+'payments/pay_Fictional/refund','POST',body),call(base+'orders/order_Fictional','DELETE'),
  call(base+'payments'),call(base+'orders/order_Fictional?extra=1')
 ])assert.equal((await service(request)).status,502);
 assert.equal(seen.length,5);
 assert.equal(seen[0].opts.redirect,'error');
 assert.equal(Object.hasOwn(seen[0].opts.headers,'Cookie'),false);
 assert.equal((await createProviderService(bindings)(call(base+'orders','POST',body))).status,502);
 assert.throws(()=>localBindings({...inputs,RAZORPAY_TEST_KEY_ID:'rzp_live_Fictional'}));
 assert.throws(()=>localBindings({...inputs,RAZORPAY_TEST_OFFER_KEY:'mismatch'}));
});
for(const annual of [false,true])test('local app auth, order and signature checks with stub provider '+(annual?'annual publication':'legacy checkout'),{timeout:180000},async t=>{
 const origin=annual?loopbackOrigin:'https://127.0.0.1:8788';
 const inputs=annual?{...baseline,PAYMENT_PRICE_PAISA:'199900',TEST_HOSTING_OFFER:JSON.stringify({key:annualTest.key}),RAZORPAY_TEST_OFFER_KEY:annualTest.key}:baseline;
 if(annual){
  assert.throws(()=>localBindings({...inputs,PAYMENT_PRICE_PAISA:'100'},origin));
  assert.throws(()=>localBindings({...inputs,TEST_HOSTING_OFFER:baseline.TEST_HOSTING_OFFER},origin));
  assert.throws(()=>localBindings(inputs));
 }
 const dist=await fs.mkdtemp(resolve(tmpdir(),'razorpay-local-static-'));
 t.after(()=>fs.rm(dist,{recursive:true,force:true}));
 await fs.mkdir(resolve(dist,'app'));
 // Exact current public JS; minimal static shell for mount route verification.
 // Full compiled UI/Chromium remains existing separate suite.
 for(const name of ['studio.js','razorpay-test-checkout.js'])
  await fs.copyFile(resolve('public/app',name),resolve(dist,'app',name));
 await fs.writeFile(resolve(dist,'app/index.html'),'<!doctype html><title>Fictional static fixture</title>');
 let order=null,captured=false,posts=0,reads=0;
 const fake=async(url,opts)=>{
  const u=new URL(url);
  if(opts.method==='POST'){posts++;const x=JSON.parse(opts.body);
    order={entity:'order',id:'order_Fictional1',receipt:x.receipt,amount:x.amount,currency:x.currency,status:'created',amount_paid:0,amount_due:x.amount};
    return Response.json(order);
  }
  reads++;
  const payment={entity:'payment',id:'pay_Fictional1',order_id:order.id,amount:order.amount,currency:'INR',status:'captured',captured:true,amount_refunded:0,refund_status:null};
  if(u.pathname.endsWith('/payments'))return Response.json({entity:'collection',count:captured?1:0,items:captured?[payment]:[]});
  if(u.pathname==='/v1/payments/'+payment.id)return Response.json(payment);
  if(u.pathname==='/v1/orders/'+order.id)return Response.json(captured?{...order,status:'paid',amount_paid:order.amount,amount_due:0}:order);
  if(u.pathname==='/v1/orders')return Response.json({entity:'collection',count:1,items:[order]});
  throw Error('unexpected mock');
 };
 const password='Fictional mount passphrase only';
 const mounted=await createLocalMount({inputs,password,dist,fetchImpl:fake,loopback:annual});t.after(()=>mounted.dispose());
 const {worker,db}=mounted;let cookie='';
 let reviewedVersion;
 const req=(path,data,method=data===undefined?'GET':'POST')=>worker.fetch(origin+path,{method,redirect:'manual',headers:{...(reviewedVersion?{'X-Reviewed-Draft-Version':reviewedVersion}:{}),...(cookie?{Cookie:cookie}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,status=200)=>{let x=await r;assert.equal(x.status,status,await x.clone().text());return x.json()};
 const count=async table=>(await db.prepare('SELECT count(*) AS n FROM '+table).first()).n;
 assert.equal((await req('/app/')).status,200);
 assert.equal((await req('/api/auth/sign-up/email',{email:'other@example.test',password})).status,404);
 assert.equal((await req('/api/invitations')).status,401);
 assert.equal((await worker.fetch('https://localhost:8788/api/templates')).status,404);
 assert.equal((await req('/i/fictional/')).status,404);
 const login=await req('/api/auth/sign-in/email',{email:fixtureEmail,password});assert.equal(login.status,200);
 cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');assert.ok(cookie);
 const owner=(await json(req('/api/auth/get-session'))).user;assert.equal(owner.emailVerified,true);
 const catalogue=await json(req('/api/templates'));assert.equal(catalogue.checkoutEnabled,true);
 const inv=await json(req('/api/invitations/claim-local',{templateId:'naadu',localDraftId:'9ccc4a33-1285-46d7-b5d6-cc1ccc501971',expectedOwnerId:owner.id,draft:{templateId:'naadu',title:'Fictional mount',celebrants:'Fictional family',sections:[{id:'note',type:'text',enabled:true,title:'Fictional note',text:'Fictional text'}]}}),201);
 const path='/api/invitations/'+inv.id;
 assert.equal((await req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:inputs.RAZORPAY_TEST_OFFER_KEY,amountPaisa:1})).status,400);
 assert.equal(posts,0);
 const purchase={customerPhone:'9999999999',hostingOfferKey:inputs.RAZORPAY_TEST_OFFER_KEY};
 assert.equal((await req(path+'/orders',purchase)).status,409);
 reviewedVersion=String(inv.version+1);
 assert.equal((await req(path+'/orders',purchase)).status,409);
 assert.equal(posts,0);
 reviewedVersion=String(inv.version);
 const created=await json(req(path+'/orders',{customerPhone:'9999999999',hostingOfferKey:inputs.RAZORPAY_TEST_OFFER_KEY}));assert.equal(posts,1);
 assert.equal(created.checkout.providerOrderId,'order_Fictional1');
 if(annual){
  assert.deepEqual(created.hostingOffer,annualTest);
  const saved=await json(req(path+'/orders'));
  assert.deepEqual(saved.order.hostingOffer,annualTest);
 }
 const verify='/api/orders/'+created.orderId+'/verify-razorpay';
 const fields={razorpay_order_id:'order_Fictional1',razorpay_payment_id:'pay_Fictional1'};
 const before=reads;
 assert.equal((await req(verify,fields)).status,400);
 assert.equal((await req(verify,{...fields,razorpay_signature:'0'.repeat(64)})).status,400);
 assert.equal(reads,before);assert.equal(await count('entitlements'),0);
 captured=true;
 const sig=createHmac('sha256',inputs.RAZORPAY_TEST_KEY_SECRET).update(fields.razorpay_order_id+'|'+fields.razorpay_payment_id).digest('hex');
 const settled=await json(req(verify,{...fields,razorpay_signature:sig}));
 assert.equal(settled.status,'paid');assert.equal(await count('entitlements'),1);
 assert.equal(await count('payment_captures'),1);
 if(annual){
  assert.equal(order.amount,199900);
  assert.equal(catalogue.hostingOffer.months,12);
  const jobs=()=>db.prepare('SELECT work_state,last_error,expires_at FROM publication_jobs ORDER BY generation').all();
  for(let n=0;n<30&&!await count('publication_live');n++)await new Promise(r=>setTimeout(r,100));
  const rows=(await jobs()).results;
  assert.equal(rows.length,2,JSON.stringify(rows));
  const receipt=await db.prepare('SELECT * FROM calendar_first_live_rehearsal').first();
  const first=JSON.parse(receipt.receipt_json);
  assert.equal(rows[1].expires_at,addHostingCalendarMonthsIst(first.uploaded,12));
  assert.equal(await count('publication_live'),1,JSON.stringify(rows));
  const guest=await req('/i/'+receipt.public_id+'/');
  assert.equal(guest.status,200);
  assert.match(await guest.text(),/Fictional mount/);
  return;
 }
 assert.equal(await count('publication_jobs'),1);
 assert.equal(await count('publication_live'),0);
 assert.equal((await req(path+'/publish',{idempotencyKey:'fixture'})).status,404);
 assert.equal((await req('/i/fictional/')).status,404);
 assert.equal(posts,1);
});

test('actual HTTPS socket presents the explicitly supplied local leaf and does not bypass verification',{timeout:180000},async t=>{
 const temp=await fs.mkdtemp(resolve(tmpdir(),'razorpay-local-tls-'));
 t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 const dist=resolve(temp,'dist'),keyPath=resolve(temp,'loopback.key.pem'),certPath=resolve(temp,'loopback.cert.pem');
 await fs.mkdir(resolve(dist,'app'),{recursive:true});
 for(const name of ['studio.js','razorpay-test-checkout.js'])
  await fs.copyFile(resolve('public/app',name),resolve(dist,'app',name));
 const html='<!doctype html><title>Fictional HTTPS fixture</title>';
 await fs.writeFile(resolve(dist,'app/index.html'),html);
 // Generate only disposable localhost TLS material; no real key in source,
 // output, browser store or system trust. The external process never networks.
 const cert=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN=127.0.0.1',
  '-addext','subjectAltName=IP:127.0.0.1','-addext','basicConstraints=critical,CA:FALSE',
  '-addext','keyUsage=critical,digitalSignature,keyEncipherment','-addext','extendedKeyUsage=serverAuth',
  '-keyout',keyPath,'-out',certPath],{stdio:'ignore',shell:false});
 assert.equal(cert.status,0,'openssl failed to create fictional loopback leaf');
 await fs.chmod(keyPath,0o600);await fs.chmod(certPath,0o600);
 const mounted=await createLocalMount({inputs,password:'Fictional TLS test passphrase',dist,listen:true,tls:{keyPath,certPath}});
 // Dispose the listener on any assertion failure. No provider fetcher passed.
 try{
  const ca=await fs.readFile(certPath);
  const request=(trust)=>new Promise((resolve,reject)=>get(origin+'/app/',{...(trust?{ca}:{}),rejectUnauthorized:true},r=>{
   let body='';r.setEncoding('utf8');r.on('data',x=>body+=x);r.on('end',()=>resolve({status:r.statusCode,body}));r.on('error',reject);
  }).on('error',reject));
  await assert.rejects(request(false));
  assert.deepEqual(await request(true),{status:200,body:html});
  assert.equal((await mounted.db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 }finally{await mounted.dispose()}
});
