import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {chromium,expect} from '@playwright/test';
import {resolve,extname,sep} from 'node:path';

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
   const pay={entity:'payment',id:'pay_combined'+id.slice('order_fixture'.length),order_id:id,amount:row.amount,currency:'INR',status:x.capture?'captured':'authorized',captured:Boolean(x.capture),amount_refunded:0,refund_status:null};
   Object.assign(row,x.capture?{status:'paid',amount_paid:row.amount,amount_due:0}:{status:'attempted'});payments.set(pay.id,pay);
  }
  return Response.json({ok:true});
 })();
 env={...env,...(formalEnabled?{INVITATION_FORMAL_NAADU_RELEASE:JSON.stringify({version:8,approvalRef:'fictional-formal-test',effectiveAt:1,templates:['naadu']})}:{}),...(navigationEnabled?{INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fictional-navigation-test',effectiveAt:1,templates:['naadu']})}:{}),PAYMENT_TEST_PROVIDER:selected,...(offerKeyOverride===undefined?{}:{RAZORPAY_TEST_OFFER_KEY:offerKeyOverride}),...(cfConfigured?{CASHFREE_CLIENT_ID:'fictional-cf',CASHFREE_CLIENT_SECRET:'fictional-cf-secret',CASHFREE_MODE:'sandbox'}:{})};
 return (enabled?app:off).fetch(req,env,ctx);
}};
`;
const baseMigrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const ordinarySql=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);

const dist=resolve(process.env.RAZORPAY_STATIC_DIST||'dist');
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const rzScript='window.rzLoads=(window.rzLoads||0)+1;window.Razorpay=class { constructor(options){window.rzOptions=options;window.rzHandler={};} on(name,handler){window.rzHandler[name]=handler} open(){window.rzOpens=(window.rzOpens||0)+1} };';
const sdkURL='https://checkout.razorpay.com/v1/checkout.js';
test('actual compiled Customer legacy V1/V4 TEST checkout and recovery coexist with reviewed local Naadu V8',{timeout:240000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 const compiled=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],outbound='route-deny-egress';
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'route-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:compiled.outputFiles[0].text}],bindings,outboundService:outbound,d1Databases:{DB:'combined-db'},r2Buckets:{DRAFTS:'combined-drafts',PUBLISHED_HTML:'combined-live',PUBLIC_ASSETS:'combined-assets'}},
  {name:outbound,compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',serviceBindings:{DENY(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(outgoing,[])});
 const db=await mf.getD1Database('DB','route-app'),worker=await mf.getWorker('route-app');
 for(const path of baseMigrations)await db.batch(ordinarySql(await fs.readFile('workers/application/migrations/'+path,'utf8')).map(x=>db.prepare(x)));
 for(const optional of ['formal-invitation-review','razorpay-test']){
  const migration=(await fs.readFile('workers/application/optional-migrations/'+optional+'/0001.sql','utf8')).split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
  await db.batch(migration.map(x=>db.prepare(x)));
 }
 let cookies=[];
 const direct=(path,data,options={})=>worker.fetch(origin+path,{method:options.method??(data===undefined?'GET':'POST'),headers:{...(cookies.length?{Cookie:cookies.join('; ')}:{}),...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)}),redirect:'manual'});
 const json=async(p,status=200)=>{const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json()};
 const control=async x=>assert.equal((await direct('/__fixture/control',x)).status,200);
 const providerCalls=async()=>(await direct('/__fixture/evidence')).json();
 const row=async(q,...args)=>db.prepare(q).bind(...args).first();
 const count=async table=>(await row('SELECT count(*) AS n FROM '+table)).n;
 const makeProof=(order,payment,valid=true)=>({razorpay_order_id:order,razorpay_payment_id:payment,razorpay_signature:valid?createHmac('sha256',secret).update(order+'|'+payment).digest('hex'):'0'.repeat(64)});
 const email='fictional-combined@example.invalid',password='Fictional combined checkout passphrase';
 await json(direct('/api/auth/sign-up/email',{name:'Fictional combined owner',email,password}));
 const captured=await row("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1");
 const mail=await readAuthEmail(bindings,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await worker.fetch(mail.url,{redirect:'manual'});assert.ok([200,302,303].includes(verified.status));
 const login=await direct('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200);
 cookies=login.headers.getSetCookie().map(value=>value.split(';')[0]);assert.ok(cookies.length>0);
 const user=(await json(direct('/api/auth/get-session'))).user;assert.equal(user.emailVerified,true);
 const titles=['Fictional older V1 invitation','Fictional navigation V4 invitation','Fictional formal V8 invitation'];
 const invs=[];
 for(let i=0;i<2;i++){
  await control({navigationEnabled:i===1});
  const blank=await json(direct('/api/invitations',{templateId:'naadu'}),201);
  const done=await json(direct('/api/invitations/'+blank.id,{version:blank.version,draft:{...blank.draft,title:titles[i],
   sections:[{id:'note',type:'text',enabled:true,title:'Fictional note',text:'Fictional text'}]}},{method:'PUT'}));
  if(i===0)assert.equal(done.draft._versions,undefined);else assert.deepEqual(done.draft._versions,{schema:1,template:4,renderer:4});
  invs.push(done);
 }
 // The actual local technical release is selected on the server, never in a browser request.
 await control({navigationEnabled:false,formalEnabled:true});
 const blank=await json(direct('/api/invitations',{templateId:'naadu'}),201);
 assert.deepEqual(blank.draft._versions,{schema:2,template:8,renderer:8});
 const formal=await json(direct('/api/invitations/'+blank.id,{version:blank.version,draft:{...blank.draft,title:titles[2],
  sections:[{id:'formal-one',type:'text',enabled:true,title:'Fictional invitation wording',text:'Fictional family invites you.'}],
  formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:'Fictional inviting person',role:'Host',honorific:''}],functionIds:[]}]}},{method:'PUT'}));
 invs.push(formal);
 const formalPath='/api/invitations/'+formal.id, review= formalPath+'/formal-review';
 assert.deepEqual(await json(direct(review+'?draftVersion='+formal.version)),{state:'needs-review',draftVersion:formal.version});
 // Default-off app has no injected provider; actual readiness must remain absent.
 assert.equal((await json(direct('/api/templates'))).checkoutEnabled,false);
 assert.equal(await count('payment_orders'),0);
 await control({enabled:true});
 assert.equal((await json(direct('/api/templates'))).checkoutEnabled,true);
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 await context.addCookies(cookies.map(pair=>{const i=pair.indexOf('=');return {name:pair.slice(0,i),value:pair.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}}));
 const requests=[],sdk=[],unexpected=[],errors=[];
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  if(u.href===sdkURL){sdk.push(u.href);return route.fulfill({status:200,contentType:'text/javascript',body:rzScript});}
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(req.resourceType()==='image'||req.resourceType()==='media'||u.pathname.startsWith('/brand/')||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/__fixture/')){unexpected.push('browser fixture control');return route.abort();}
  if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
   const path=u.pathname;
   if(!['GET','HEAD'].includes(method)&&!(method==='POST'&&(path===review||/^\/api\/invitations\/[a-f0-9-]{36}\/orders$/.test(path)||/^\/api\/orders\/shv_[a-f0-9]{32}(?:\/verify-razorpay)?$/.test(path)))){
    unexpected.push(method+' '+path);return route.abort();
   }
   const headers=await req.allHeaders();delete headers['content-length'];
   const body=req.postDataBuffer()||undefined;
   const response=await worker.fetch(req.url(),{method,headers,redirect:'manual',...(body?{body}:{})});
   requests.push({method,path,status:response.status,body:body?req.postDataJSON():null});
   const outgoingHeaders=Object.fromEntries(response.headers);delete outgoingHeaders['content-length'];delete outgoingHeaders['content-encoding'];
   return route.fulfill({status:response.status,headers:outgoingHeaders,body:Buffer.from(await response.arrayBuffer())});
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await fs.stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await fs.readFile(file)})}
  catch{return route.fulfill({status:404,body:''});}
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(12000);
 const checkout=page.locator('#checkout'),message=page.locator('#studio-status'),payment=page.locator('#payment-status'),check=page.locator('#refresh-payment');
 const paid='Payment confirmed. You do not need to pay again.',unconfirmed='Payment isn’t confirmed yet. Check this order before paying.';
 const open=async i=>{
  await page.goto(origin+'/app/?invitation='+invs[i].id,{waitUntil:'domcontentloaded',timeout:30000});
  await expect(page.locator('#editor [name="title"]')).toHaveValue(titles[i]);
 };
 const stored=async i=>row('SELECT * FROM payment_orders WHERE invitation_id=?',invs[i].id);
 const providerPosts=async()=>(await providerCalls()).filter(x=>x.method==='POST').length;
 const launch=async (i,resume=false)=>{
  const before=await page.evaluate(()=>window.rzOpens||0);
  const button=checkout.getByRole('button',{name:resume?'Resume existing checkout':'Continue to checkout'});
  await expect(button).toBeVisible();
  if(!resume){
   await checkout.locator('[name=customerPhone]').fill('9999999999');
   await expect(checkout.getByLabel('TEST hosting plan')).toBeVisible();
   await checkout.getByLabel('TEST hosting plan').selectOption(offer);
   await expect(checkout.getByLabel('TEST hosting plan')).toHaveValue(offer);
  }
  await button.click();
  try{await page.waitForFunction(n=>window.rzOpens===n,before+1)}catch(error){
   t.diagnostic(JSON.stringify({phase:'modal wait',draftIndex:i,resume,status:await message.textContent(),error:await page.locator('#studio-error').textContent(),sdkCount:sdk.length,requests:requests.filter(x=>x.method==='POST').map(x=>({method:x.method,status:x.status,kind:x.path.endsWith('/verify-razorpay')?'verify':x.path.endsWith('/orders')?'order':'check'})),unexpected,errors,providerCreates:await providerPosts()}));throw error;
  }
  const order=await stored(i);assert.ok(order);
  const options=await page.evaluate(()=>{const o=window.rzOptions;return {key:o.key,order_id:o.order_id,amount:o.amount,currency:o.currency,retry:o.retry}});
  assert.deepEqual(options,{key:bindings.RAZORPAY_TEST_KEY_ID,order_id:order.provider_order_id,amount:12345,currency:'INR',retry:{enabled:false}});
  const pinned=JSON.parse((await row('SELECT snapshot FROM revisions WHERE id=?',order.revision_id)).snapshot);
 assert.deepEqual(pinned._versions,{schema:1,template:i===0?1:4,renderer:i===0?1:4});
 assert.equal(order.provider,'razorpay');assert.equal(order.provider_mode,'test');assert.equal(order.payer_subject,user.id);
  await expect(checkout).toBeHidden();await expect(page.locator('#publish')).toBeHidden();
  assert.notEqual(await payment.textContent(),paid);
  return order;
 };
 // Actual native capture settlement and truthful browser confirmation.
 await open(0);const a=await launch(0);assert.equal(await providerPosts(),1);assert.equal(await count('entitlements'),0);
 await control({capture:a.provider_order_id});
 const proof=makeProof(a.provider_order_id,'pay_combined1');
 const verifyResponse=page.waitForResponse(r=>r.url()===origin+'/api/orders/'+a.id+'/verify-razorpay');
 await page.evaluate(p=>{window.rzOptions.handler(p);window.rzOptions.handler(p);window.rzOptions.modal.ondismiss()},proof);
 assert.equal((await verifyResponse).status(),200);
 await expect(payment).toHaveText(paid);await expect(checkout).toBeHidden();
 await expect(page.locator('#publication-status')).toContainText('being published');
 await expect(page.getByRole('link',{name:'Open permanent invitation',exact:true})).toHaveCount(0);
 assert.equal((await stored(0)).state,'paid');
 assert.equal(await count('payment_captures'),1);assert.equal(await count('entitlements'),1);assert.equal(await count('publication_jobs'),1);
 assert.equal((await row('SELECT order_id FROM entitlements WHERE invitation_id=?',invs[0].id)).order_id,a.id);
 assert.equal(requests.filter(x=>x.path==='/api/orders/'+a.id+'/verify-razorpay').length,1);
 await page.reload({waitUntil:'domcontentloaded'});await expect(payment).toHaveText(paid);assert.equal(await providerPosts(),1);
 // A separate ordinary fictional draft: dismissal leaves pending, reload
 // retains the original order; explicit resume does not create a new order.
 await open(1);const b=await launch(1);assert.equal(await providerPosts(),2);
 const dismissCheck=page.waitForResponse(r=>r.url()===origin+'/api/orders/'+b.id&&r.request().method()==='POST');
 await page.evaluate(()=>window.rzOptions.modal.ondismiss());assert.equal((await dismissCheck).status(),200);
 await expect(message).toHaveText(unconfirmed);await expect(checkout).toBeHidden();await expect(check).toBeVisible();
 assert.equal(await count('entitlements'),1);
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#editor [name="title"]')).toHaveValue(titles[1]);
 const resumed=await launch(1,true);assert.equal(resumed.id,b.id);assert.equal(resumed.provider_order_id,b.provider_order_id);assert.equal(await providerPosts(),2);
 // Same exact provider, immutable snapshot and order after explicit recovery.
 assert.equal(resumed.provider,b.provider);assert.equal(resumed.provider_mode,b.provider_mode);assert.equal(resumed.revision_id,b.revision_id);
 const secondDismiss=page.waitForResponse(r=>r.url()===origin+'/api/orders/'+b.id&&r.request().method()==='POST');
 // Explicit SDK dismiss, normal server cooldown may hold readback after the recent check.
 await page.evaluate(()=>window.rzOptions.modal.ondismiss());
 const secondResponse=await secondDismiss;assert.ok([200,429].includes(secondResponse.status()));
 if(secondResponse.status()===429)assert.equal((await secondResponse.json()).error,'payment_check_cooldown');
 await expect(message).toHaveText(unconfirmed);
 const beforeFormal=await providerCalls(), sdkBefore=sdk.length;
 const tables=['payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','revisions'];
 const countsBefore=await Promise.all(tables.map(count));
 const legacyOrders=await Promise.all([stored(0),stored(1)]);
 const legacyRevisions=await Promise.all(legacyOrders.map(o=>row('SELECT * FROM revisions WHERE id=?',o.revision_id)));
 // A real selected V8 owner editor remains reviewable despite globally enabled legacy checkout.
 await open(2);await expect(page.locator('#formal-review-panel')).toBeVisible();
 await expect(page.locator('#formal-share-controls')).toBeHidden();
 await expect(page.locator('#formal-permanent-controls')).toBeHidden();
 await expect(page.locator('#checkout')).toBeHidden();
 await expect(page.locator('#formal-review-check')).toBeEnabled();
 const getReview=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='GET'&&new URL(r.url()).searchParams.get('draftVersion')===String(formal.version));
 await page.locator('#formal-review-check').click();
 assert.deepEqual(await (await getReview).json(),{state:'needs-review',draftVersion:formal.version});
 await expect(page.locator('#formal-review-record')).toBeEnabled();
 const reviewing=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='POST');
 await page.locator('#formal-review-record').click();const receiptResponse=await reviewing;
 assert.equal(receiptResponse.status(),200);assert.deepEqual(receiptResponse.request().postDataJSON(),{draftVersion:formal.version});
 const receipt=await receiptResponse.json();assert.equal(receipt.state,'review-recorded');assert.equal(receipt.replayed,false);
 assert.equal((await row('SELECT receipt_id FROM formal_invitation_reviews WHERE invitation_id=? AND draft_version=?',formal.id,formal.version)).receipt_id,receipt.receiptId);
 await expect(page.locator('#formal-review-status')).toContainText('Review recorded for this saved version');
 const newPage=context.waitForEvent('page');await page.locator('#private-preview').click();const popup=await newPage;
 const formalBlock=popup.locator('#guest-section-formal-one');
 await expect(formalBlock.locator('.inviting-parties bdi').first()).toHaveText('Fictional inviting person');
 await expect(formalBlock.locator('.formal-wording')).toHaveText('Fictional family invites you.');
 await popup.close();
 // Deliberately reviewed does not mean released to external actions. Actual own local route,
 // not forged permission. J's separate native tests cover malformed immutable prior orders.
 for(const action of ['orders','previews','publish','publication']){
  const res=await json(direct(formalPath+'/'+action,action==='orders'?{customerPhone:'9999999999',hostingOfferKey:offer}:{}),409);
  assert.equal(res.error,'formal_external_action_unavailable');
 }
 assert.equal(sdk.length,sdkBefore);assert.equal(await page.evaluate(()=>window.rzOpens||0),0);
 assert.deepEqual(await providerCalls(),beforeFormal);
 assert.deepEqual(await Promise.all(tables.map(count)),countsBefore);
 assert.deepEqual(await Promise.all([stored(0),stored(1)]),legacyOrders);
 assert.deepEqual(await Promise.all(legacyOrders.map(o=>row('SELECT * FROM revisions WHERE id=?',o.revision_id))),legacyRevisions);
 assert.equal(await count('formal_invitation_reviews'),1);
 assert.equal(await count('payment_orders'),2);assert.equal(await count('payment_captures'),1);
 assert.equal(await count('entitlements'),1);assert.equal(await count('publication_jobs'),1);assert.equal(await count('publication_live'),0);
 assert.equal(await count('preview_grants'),0);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.equal(await providerPosts(),2);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
 assert.ok(!requests.some(x=>x.method==='POST'&&x.path===formalPath+'/orders'));
 t.diagnostic('Actual composed legacy V1 captured and V4 same pinned order recovery; real reviewed local formal V8 private preview, external actions held, no new provider or financial/visibility rows.');
});
