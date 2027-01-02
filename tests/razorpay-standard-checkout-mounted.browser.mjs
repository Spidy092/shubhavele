import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {emptyInvitation,INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';

// Real compiled Customer /app/ shell and public app script. All HTTP and SDK
// requests intercepted before network; fictional DTOs only, no native Worker,
// identity, provider, actual payment, publication, media or external access.
const dist=resolve(process.env.RAZORPAY_STATIC_DIST||'dist');
const owner='fictional-owner';
const invite='fictional-invitation',other='fictional-other-invitation';
const renewalId='shv_'+'b'.repeat(32);
const appId='shv_'+'a'.repeat(32),rpId='order_FictionalOnly',keyId='rzp_test_FictionalOnly';
const price={amountPaisa:19900,currency:'INR'},expiresAt=Date.now()+600000;
const base={orderId:appId,invitationId:invite,revisionId:'fictional-revision',status:'active',entitled:false,entitlementOrderId:null,duplicateCapture:false,expiresAt,...price};
const rzOrder={...base,paymentProvider:'razorpay',paymentMode:'test',paymentSessionId:null,
 checkout:{provider:'razorpay',mode:'test',keyId,providerOrderId:rpId,...price}};
const cashfreeOrder={...base,paymentMode:'sandbox',paymentSessionId:'fictional-legacy-session'};
const proof={razorpay_order_id:rpId,razorpay_payment_id:'pay_FictionalOnly',razorpay_signature:'a'.repeat(64)};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const rzScript='window.rzLoads=(window.rzLoads||0)+1;window.Razorpay=class { constructor(options){window.rzOptions=options;window.rzHandler={};} on(name,handler){window.rzHandler[name]=handler} open(){window.rzOpens=(window.rzOpens||0)+1} };';
const cfScript='window.cfLoads=(window.cfLoads||0)+1;window.Cashfree=({mode})=>({checkout:async options=>{window.cfLaunch={mode,...options};return {error:{}}}});';
const apiReadback=order=>({...order,checkout:undefined});
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']})});
test.after(async()=>{await browser?.close()});
async function fixture(t,mode){
 const site=mode==='site',origin=site?'https://shubhavele.life':'http://127.0.0.1:19994';
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 const calls=[],sdk=[],unexpected=[],errors=[];let offline=false,version=0,existing=mode==='reload-resume'?rzOrder:null,paid=false,renewalReads=0,currentOwner=owner;
 const draft=id=>({...emptyInvitation('classic-ivory'),title:id===invite?'Fictional invitation':'Other fictional invitation',celebrants:'Synthetic A & B'});
 const rows=[invite,other].map(id=>({id,title:draft(id).title,version:1,draft:draft(id)}));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.href==='https://checkout.razorpay.com/v1/checkout.js'){sdk.push('razorpay');return route.fulfill({status:200,contentType:'text/javascript',body:rzScript})}
  if(u.href==='https://sdk.cashfree.com/js/v3/cashfree.js'){sdk.push('cashfree');return route.fulfill({status:200,contentType:'text/javascript',body:cfScript})}
  if(u.origin!==origin||req.resourceType()==='media'||u.pathname.startsWith('/brand/')||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   const path=site?u.pathname.replace('/api/site-test/','/api/'):u.pathname;
   if(site&&path==='/api/offer')return json({hostingOffer:{amountPaisa:199900,currency:'INR',key:'annual',months:12,starts:'first-publication',calendar:'Asia/Kolkata'}});
   if(site&&path==='/api/templates')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:false});
   if(site&&path.endsWith('/qr')&&paid&&!offline){
    return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg"/>'});
   }
   if(site&&path.endsWith('/publication')&&paid){
    if(method==='POST'){
     const {action,tag}=req.postDataJSON();
     if(tag!=='version-'+version||!['withdraw','publish'].includes(action))return json({},409);
     calls.push(['publication',action]);version++;offline=action==='withdraw';
    }
    // The first read after renewal still points to the prior purchase.
    const renewed=existing.orderId===renewalId&&renewalReads++>0;
    const receipts=[{orderId:appId,paidAt:Date.now(),renewal:false}];
    if(renewed)receipts.push({orderId:renewalId,paidAt:Date.now(),renewal:true});
    return json({state:offline?'unpublished':'live',entitled:false,url:null,hostingExpiresAt:Date.now()+9000000+(renewed?31536000000:0),
     siteTestPath:offline?null:'/i/test/11111111-1111-1111-1111-111111111111/',publicationTag:'version-'+version,receipts,
     renewableOrderId:renewed?renewalId:appId,revisionId:base.revisionId});
   }
   if(site&&method==='POST'&&path.endsWith('/orders')){
    calls.push(['order',req.postDataJSON()]);
    existing={...rzOrder,orderId:paid?renewalId:appId,amountPaisa:199900,checkout:{...rzOrder.checkout,providerOrderId:paid?'order_RenewOnly':rpId,amountPaisa:199900}};
    return json(existing);
   }
   if(site&&method==='POST'&&path.endsWith('/verify-razorpay')){
    paid=true;existing={...existing,status:'paid',checkout:undefined};return json(existing);
   }
   if(method==='GET'){
    if(path==='/api/auth/capabilities')return json({password:true,google:false});
    if(path==='/api/auth/get-session')return json({user:{id:currentOwner,email:'fictional@example.invalid',emailVerified:true}});
    if(path==='/api/auth/operator-capabilities'||path==='/api/save-date/capabilities')return json({},404);
    if(path==='/api/templates')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:true,paymentCheckEnabled:true,sandboxPrice:price,sharedPreviewsEnabled:false});
    if(path==='/api/invitations')return json({ownerId:currentOwner,invitations:currentOwner===owner?rows:[]});
    const m=path.match(/^\/api\/invitations\/([^/]+)(?:\/(publication|orders))?$/);
    if(m&&[invite,other].includes(m[1])){
     if(!m[2])return json({invitation:rows.find(x=>x.id===m[1])});
     if(m[2]==='publication')return json({state:'not-published',entitled:m[1]===invite&&paid});
     if(m[2]==='orders')return json({order:m[1]===invite&&existing?apiReadback(existing):null});
    }
    if(path==='/api/orders/'+appId&&existing)return json(apiReadback(existing));
   }
   if(method==='POST'&&path==='/api/invitations/'+invite+'/orders'){
    calls.push(['order',req.postDataJSON()]);
    if(mode==='cashfree'||(mode==='resume-switch'&&calls.filter(x=>x[0]==='order').length>1))existing=cashfreeOrder;
    else if(mode==='mixed')existing={...rzOrder,paymentSessionId:'fictional-mixed-session'};
    else if(mode==='live')existing={...rzOrder,checkout:{...rzOrder.checkout,keyId:'rzp_live_FictionalOnly'}};
    else if(mode==='wrong-quote')existing={...rzOrder,amountPaisa:20000,checkout:{...rzOrder.checkout,amountPaisa:20000}};
    else if(mode==='unknown')existing={...cashfreeOrder,paymentProvider:'unapproved-provider'};
    else existing=rzOrder;
    if(calls.filter(x=>x[0]==='order').length>1){
     if(mode==='resume-bodyless')return route.fulfill({status:204,body:''});
     if(mode==='resume-revision')existing={...rzOrder,revisionId:'fictional-changed-revision'};
     if(mode==='resume-expiry')existing={...rzOrder,expiresAt:expiresAt+600000};
     if(mode==='resume-provider')existing={...rzOrder,checkout:{...rzOrder.checkout,providerOrderId:'order_ChangedFictional'}};
     if(mode==='resume-quote')existing={...rzOrder,amountPaisa:20000,checkout:{...rzOrder.checkout,amountPaisa:20000}};
    }
    if(mode==='wrapper-outer-rz')return json({order:{...cashfreeOrder,paymentProvider:'cashfree_sandbox'},paymentProvider:'razorpay',paymentMode:'test'});
    if(mode==='wrapper-outer-cf')return json({order:rzOrder,paymentProvider:'cashfree_sandbox',paymentMode:'sandbox'});
    if(mode==='snake-session')return json({...rzOrder,payment_session_id:'fictional-legacy-alias'});
    if(mode==='wrapper-snake')return json({order:rzOrder,payment_session_id:'fictional-legacy-alias'});
    if(mode==='legacy-paid-alias')return json({...rzOrder,paid:true});
    if(mode==='legacy-verified-alias')return json({...rzOrder,paymentVerified:true});
    return json(existing);
   }
   if(method==='POST'&&path==='/api/orders/'+appId+'/verify-razorpay'){
    calls.push(['verify',req.postDataJSON()]);
    if(mode==='denied')return json({error:'fictional denied'},403);
    if(mode==='replay')return json({error:'RAZORPAY_CALLBACK_INVALID'},400);
    if(mode==='ambiguous')return json({error:'fictional unavailable'},503);
    paid=true;existing={...rzOrder,status:'paid',entitled:true,entitlementOrderId:appId,checkout:undefined};
    return json(existing);
   }
   if(method==='POST'&&path==='/api/orders/'+appId){
    calls.push(['check',req.postDataJSON()]);
    if(mode==='mixed-prior')return json({...apiReadback(existing),paymentProvider:'cashfree_sandbox',paymentMode:'test'});
    return json(apiReadback(existing));
   }
   unexpected.push(method+' '+path);return json({},404);
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort()}
  try{let path=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(path===dist||path.startsWith(dist+sep));if((await stat(path)).isDirectory())path=resolve(path,'index.html');return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)})}catch{return route.fulfill({status:404,body:''})}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 await page.goto(origin+'/app/',{waitUntil:'domcontentloaded',timeout:30000});
 await page.getByRole('button',{name:'Fictional invitation',exact:true}).click();
 const checkout=page.locator('#checkout'),button=checkout.getByRole('button',{name:mode==='reload-resume'?'Resume existing checkout':'Continue to checkout'}),check=page.locator('#refresh-payment');
 await expect(button).toBeVisible();if(mode!=='reload-resume')await checkout.locator('[name=customerPhone]').fill('9999999999');
 assert.deepEqual(sdk,[]);assert.deepEqual(calls,[]);
 return {page,checkout,button,check,calls,sdk,unexpected,errors,rows,switchAccount:()=>{currentOwner='fictional-second-owner'}};
}
const start=async f=>{await f.button.click();await f.page.waitForFunction(()=>window.rzOpens===1);};
const finish=f=>{assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.errors,[])};
test('actual mounted TEST order opens one intercepted Standard Checkout and server proof alone confirms payment',{timeout:45000},async t=>{
 const f=await fixture(t,'success');
 await f.page.evaluate(()=>{const form=document.getElementById('checkout'),button=form.querySelector('button');form.requestSubmit(button);form.requestSubmit(button)});
 await f.page.waitForFunction(()=>window.rzOpens===1);
 assert.deepEqual(f.sdk,['razorpay']);assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}]]);
 assert.deepEqual(await f.page.evaluate(()=>{const o=window.rzOptions;return {key:o.key,order_id:o.order_id,amount:o.amount,currency:o.currency,name:o.name,retry:o.retry}}),{key:keyId,order_id:rpId,amount:19900,currency:'INR',name:'Shubhavele',retry:{enabled:false}});
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();
 await f.page.evaluate(p=>{window.rzOptions.handler({...p,paid:true,extra:'fictional'});window.rzOptions.handler(p);window.rzOptions.modal.ondismiss()},proof);
 await expect(f.page.locator('#payment-status')).toHaveText('Payment confirmed. You do not need to pay again.');
 await expect(f.page.locator('#publish')).toBeVisible();assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}],['verify',proof]]);
 finish(f);
});
for(const mode of ['denied','ambiguous','dismiss','failed','wrong-proof','replay'])test('actual mounted '+mode+' keeps order pending and explicit status recovery',{timeout:45000},async t=>{
 const f=await fixture(t,mode);await start(f);
 if(mode==='dismiss')await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 else if(mode==='failed')await f.page.evaluate(()=>{window.rzHandler['payment.failed']({error:{description:'fictional provider data'}});window.rzOptions.modal.ondismiss()});
 else if(mode==='wrong-proof')await f.page.evaluate(p=>window.rzOptions.handler({...p,razorpay_order_id:'order_Different'}),proof);
 else await f.page.evaluate(p=>window.rzOptions.handler(p),proof);
 await expect(f.page.locator('#studio-status')).toHaveText((mode==='dismiss'?'Checkout closed. ':mode==='failed'?'Payment failed. ':'')+'Payment isn’t confirmed yet. Check this order before paying.');
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();await expect(f.check).toBeVisible();
 assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}],['denied','ambiguous','replay'].includes(mode)?['verify',proof]:['check',{}]]);
 await f.check.click();await expect(f.checkout.getByRole('button',{name:'Resume existing checkout'})).toBeVisible();
 assert.equal(f.calls.filter(x=>x[0]==='order').length,1);assert.equal(f.calls.at(-1)[0],'check');assert.deepEqual(f.sdk,['razorpay']);finish(f);
});
test('actual mounted old selected order handler cannot act on new invitation',{timeout:45000},async t=>{
 const f=await fixture(t,'stale');await start(f);
 await f.page.getByRole('button',{name:'Other fictional invitation',exact:true}).click();
 await expect(f.page.locator('#editor-title')).toBeVisible();await expect(f.page.locator('#draft-form [name=title]')).toHaveValue('Other fictional invitation');
 await f.page.evaluate(p=>{window.rzOptions.handler(p);window.rzOptions.modal.ondismiss()},proof);
 await f.page.waitForTimeout(200);
 assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}]]);assert.deepEqual(f.sdk,['razorpay']);
 await expect(f.page.locator('#publish')).toBeHidden();finish(f);
});
for(const mode of ['mixed','live','wrong-quote','unknown'])test('actual mounted '+mode+' fails closed, no provider SDK or fallback',{timeout:45000},async t=>{
 const f=await fixture(t,mode);await f.button.click();
 await expect(f.page.locator('#studio-status')).toHaveText(/Check (?:payment status|this order) before/);await expect(f.checkout).toBeHidden();
 await expect(f.page.locator('#publish')).toBeHidden();assert.deepEqual(f.sdk,[]);assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}]]);finish(f);
});
test('actual existing legacy Cashfree sandbox mount unchanged, no Razorpay fallback',{timeout:45000},async t=>{
 const f=await fixture(t,'cashfree');await f.button.click();
 await f.page.waitForFunction(()=>window.cfLaunch!=null);
 assert.deepEqual(await f.page.evaluate(()=>window.cfLaunch),{mode:'sandbox',paymentSessionId:'fictional-legacy-session',redirectTarget:'_self'});
 assert.deepEqual(f.sdk,['cashfree']);assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}]]);finish(f);
});

for(const mode of ['resume','resume-switch'])test('actual mounted explicit '+mode+' retains same app order and rejects provider change',{timeout:45000},async t=>{
 const f=await fixture(t,mode);await start(f);
 await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 await f.check.click();
 const resume=f.checkout.getByRole('button',{name:'Resume existing checkout'});await expect(resume).toBeVisible();await resume.click();
 if(mode==='resume'){
  await f.page.waitForFunction(()=>window.rzOpens===2);await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
  await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 }else{
  await expect(f.page.locator('#studio-status')).toHaveText('Checkout isn’t confirmed. Check payment status before paying.');
  assert.equal(await f.page.evaluate(()=>window.rzOpens),1);
 }
 assert.deepEqual(f.sdk,['razorpay']);assert.equal(f.calls.filter(x=>x[0]==='order').length,2);
 assert.deepEqual(f.calls.filter(x=>x[0]==='order').at(-1),['order',{customerPhone:'',resumeOrderId:appId}]);
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();finish(f);
});
test('return from a bank popup revalidates the same owner before verification',async t=>{
 const f=await fixture(t,'success');await start(f);
 await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(f.page.locator('#customer-scope-check')).toBeHidden();
 await f.page.evaluate(p=>window.rzOptions.handler(p),proof);
 await expect(f.page.locator('#payment-status')).toHaveText('Payment confirmed. You do not need to pay again.');
 assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}],['verify',proof]]);
 finish(f);
});

test('actual mounted old callback after verified account changes cannot submit proof or expose prior order',{timeout:45000},async t=>{
 const f=await fixture(t,'account-switch');await start(f);f.switchAccount();
 await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(f.page.locator('#studio-status')).toHaveText('Your account changed. Only the current account is shown.');
 await expect(f.page.locator('#editor')).toBeHidden();
 await f.page.evaluate(p=>{window.rzOptions.handler(p);window.rzOptions.modal.ondismiss()},proof);
 await f.page.waitForTimeout(200);
 assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}]]);assert.deepEqual(f.sdk,['razorpay']);await expect(f.page.locator('#editor')).toBeHidden();finish(f);
});

for(const mode of ['resume-revision','resume-expiry','resume-provider','resume-quote','mixed-prior'])test('peer regression '+mode+' rejects changed prior immutable pin or mixed prior mode',{timeout:45000},async t=>{
 const f=await fixture(t,mode);await start(f);
 await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 await f.check.click();const resume=f.checkout.getByRole('button',{name:'Resume existing checkout'});await expect(resume).toBeVisible();await resume.click();
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout isn’t confirmed. Check payment status before paying.');
 assert.equal(await f.page.evaluate(()=>window.rzOpens),1);assert.deepEqual(f.sdk,['razorpay']);
 assert.deepEqual(f.calls.filter(x=>x[0]==='order').at(-1),['order',{customerPhone:'',resumeOrderId:appId}]);
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();finish(f);
});
for(const mode of ['wrapper-outer-rz','wrapper-outer-cf','snake-session','wrapper-snake','legacy-paid-alias','legacy-verified-alias'])test('peer regression '+mode+' rejects contradictory wrapper/legacy aliases before SDK or paid display',{timeout:45000},async t=>{
 const f=await fixture(t,mode);await f.button.click();
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout isn’t confirmed. Check payment status before paying.');
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();
 assert.deepEqual(f.sdk,[]);assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999'}]]);finish(f);
});

test('peer regression reload-resume accepts server exact immutable order without inventing absent local provider pin',{timeout:45000},async t=>{
 const f=await fixture(t,'reload-resume');await start(f);
 assert.deepEqual(f.calls,[['order',{customerPhone:'',resumeOrderId:appId}]]);
 assert.deepEqual(f.sdk,['razorpay']);assert.equal(await f.page.evaluate(()=>window.rzOptions.order_id),rpId);
 await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();finish(f);
});

test('peer regression resume-bodyless 204 retains same-order Check only, cannot repeat checkout',{timeout:45000},async t=>{
 const f=await fixture(t,'resume-bodyless');await start(f);
 await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 await f.check.click();const resume=f.checkout.getByRole('button',{name:'Resume existing checkout'});await expect(resume).toBeVisible();await resume.click();
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout isn’t confirmed. Check payment status before paying.');
 await expect(f.checkout).toBeHidden();await expect(f.check).toBeVisible();
 assert.equal(await f.page.evaluate(()=>window.rzOpens),1);assert.deepEqual(f.sdk,['razorpay']);
 assert.deepEqual(f.calls.filter(x=>x[0]==='order').at(-1),['order',{customerPhone:'',resumeOrderId:appId}]);
 await f.check.click();await expect(resume).toBeVisible();
 assert.equal(f.calls.filter(x=>x[0]==='order').length,2);assert.deepEqual(f.calls.at(-1),['check',{}]);finish(f);
});

test('site Test checkout discloses public publication and explicitly renews the verified order',async t=>{
 const f=await fixture(t,'site');
 await f.page.locator('#hosting-plan').selectOption('annual');
 await start(f);
 await f.page.evaluate(p=>window.rzOptions.handler(p),proof);
 await expect(f.page.getByRole('link',{name:'Open guest invitation'})).toHaveAttribute('href','/i/test/11111111-1111-1111-1111-111111111111/');
 for(const name of ['Copy guest link','Republish saved changes','Take invitation offline'])await expect(f.page.getByRole('button',{name})).toBeVisible();
 await expect(f.page.getByRole('link',{name:'Download invitation QR'})).toHaveAttribute('href',/\/qr$/);
 await expect(f.page.getByText('Test purchase',{exact:true})).toBeVisible();
 await f.page.locator('#hosting-plan').selectOption('annual');
 await f.checkout.locator('[name=customerPhone]').fill('9999999999');
 await f.checkout.getByRole('button',{name:'Renew with Razorpay Test'}).click();
 await f.page.waitForFunction(()=>window.rzOpens===2);
 assert.equal(f.calls[1][1].renewalOf,appId);
 await f.page.evaluate(p=>window.rzOptions.handler(p),{...proof,razorpay_order_id:'order_RenewOnly',razorpay_payment_id:'pay_RenewOnly'});
 await expect(f.page.locator('#payment-status')).toContainText('Do not pay again');
 await expect(f.page.getByRole('link',{name:'Open guest invitation'})).toHaveCount(0);
 await f.page.locator('#refresh-publication').click();
 await expect(f.page.locator('#payment-status')).toHaveText('Test renewal confirmed. No real charge.');
 await expect(f.page.getByText('Test renewal',{exact:true})).toBeVisible();
 await expect(f.page.locator('#refresh-publication')).toBeVisible();
 finish(f);
});

test('site Test owner copies, downloads, republishes, withdraws and restores one guest link',async t=>{
 const f=await fixture(t,'site'),page=f.page;
 await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:'https://shubhavele.life'});
 await page.locator('#hosting-plan').selectOption('annual');
 await start(f);
 await page.evaluate(p=>window.rzOptions.handler(p),proof);
 const link=page.getByRole('link',{name:'Open guest invitation'});
 await expect(link).toBeVisible();
 const href=await link.getAttribute('href');
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await click('Copy guest link');
 await expect(page.locator('#studio-status')).toHaveText('Guest link copied.');
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://shubhavele.life'+href);
 const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Download invitation QR'}).click()]);
 assert.equal(file.suggestedFilename(),'invitation-qr.svg');
 page.on('dialog',d=>d.accept());
 await click('Republish saved changes');
 await expect(page.locator('#studio-status')).toContainText('published at the same link');
 await click('Take invitation offline');
 await expect(link).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Download invitation QR'})).toHaveCount(0);
 await click('Restore guest link');
 await expect(link).toHaveAttribute('href',href);
 assert.deepEqual(f.calls.filter(([type])=>type==='publication').map(x=>x[1]),['publish','withdraw','publish']);
 assert.equal(f.calls.filter(([type])=>type==='order').length,1);
 finish(f);
});

test('remote draft version is announced and requires an explicit fresh read',async t=>{
 const f=await fixture(t,'site'),p=f.page;
 const row=f.rows[0];
 row.version=2;
 row.title=row.draft.title='Second device title';
 await p.locator('#invite-list-refresh').click();
 await expect(p.locator('#invite-open-feedback')).toContainText('A newer draft is saved (version 2)');
 row.version=1;
 await p.locator('#invite-reopen').click();
 await expect(p.locator('#invite-open-feedback')).toContainText('changed while it was loading');
 row.version=2;
 await p.locator('#invite-open-retry').click();
 await expect(p.locator('#invite-open-feedback')).toBeHidden();
 await expect(p.locator('#invite-list button[aria-current=true]')).toContainText('Second device title');
 assert.deepEqual(f.calls,[]);finish(f);
});
