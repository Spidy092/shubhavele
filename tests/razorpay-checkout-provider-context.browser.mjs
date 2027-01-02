import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {emptyInvitation,INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';

// Exact locally compiled existing Customer shell/H checkout mount. All API
// DTOs fictional, known SDK URLs intercepted with inert constructors; no
// actual merchant, SDK load, account, media, authority or payment.
const dist=resolve(process.env.RAZORPAY_STATIC_DIST||'dist');
const origin='http://127.0.0.1:19994',owner='fictional-owner',invite='fictional-invitation',other='fictional-other-invitation';
const appId='shv_'+'a'.repeat(32),rpId='order_FictionalContext',keyId='rzp_test_FictionalContext';
const price={amountPaisa:19900,currency:'INR'},expiresAt=Date.now()+600000,offer={key:'fictional-test-offer',days:30};
const base={orderId:appId,invitationId:invite,revisionId:'fictional-revision',status:'active',entitled:false,entitlementOrderId:null,duplicateCapture:false,expiresAt,...price};
const rzOrder={...base,paymentProvider:'razorpay',paymentMode:'test',paymentSessionId:null,checkout:{provider:'razorpay',mode:'test',keyId,providerOrderId:rpId,...price}};
const cashfreeOrder={...base,paymentMode:'sandbox',paymentSessionId:'fictional-legacy-session'};
const proof={razorpay_order_id:rpId,razorpay_payment_id:'pay_FictionalContext',razorpay_signature:'a'.repeat(64)};
const rzScript='window.rzLoads=(window.rzLoads||0)+1;window.Razorpay=class {constructor(options){window.rzOptions=options;window.rzHandler={}} on(name,handler){window.rzHandler[name]=handler} open(){window.rzOpens=(window.rzOpens||0)+1}};';
const cfScript='window.Cashfree=({mode})=>({checkout:async options=>{window.cfLaunch={mode,...options};return {error:{}}}});';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const contextText='Razorpay · Test mode (no real charge)';
const summary=order=>{const {checkout,paymentSessionId,...safe}=order;return safe;};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>await browser?.close());
async function fixture(t,mode,{legacyShell=false}={}){
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 let existing=mode==='mixed-summary'?{...rzOrder,paymentMode:'sandbox'}:null,paid=false,currentOwner=owner;
 const calls=[],sdk=[],unexpected=[],errors=[];
 const draft=id=>({...emptyInvitation('classic-ivory'),title:id===invite?'Fictional invitation':'Other fictional invitation',celebrants:'Synthetic A & B'});
 const rows=[invite,other].map(id=>({id,title:draft(id).title,version:1,draft:draft(id)}));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.href==='https://checkout.razorpay.com/v1/checkout.js'){sdk.push('razorpay');return route.fulfill({status:200,contentType:'text/javascript',body:rzScript});}
  if(u.href==='https://sdk.cashfree.com/js/v3/cashfree.js'){sdk.push('cashfree');return route.fulfill({status:200,contentType:'text/javascript',body:cfScript});}
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||u.pathname.startsWith('/brand/')||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(u.pathname.startsWith('/api/')){
   const p=u.pathname;
   if(method==='GET'){
    if(p==='/api/auth/capabilities')return json({password:true,google:false});
    if(p==='/api/auth/get-session')return json({user:{id:currentOwner,email:'fictional@example.invalid',emailVerified:true}});
    if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
    if(p==='/api/templates')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:true,paymentCheckEnabled:true,sandboxPrice:price,hostingOffer:offer,sharedPreviewsEnabled:false});
    if(p==='/api/invitations')return json({ownerId:currentOwner,invitations:currentOwner===owner?rows:[]});
    const m=p.match(/^\/api\/invitations\/([^/]+)(?:\/(publication|orders))?$/);
    if(m&&currentOwner===owner&&[invite,other].includes(m[1])){
     if(!m[2])return json({invitation:rows.find(x=>x.id===m[1])});
     if(m[2]==='publication')return json({state:'not-published',entitled:m[1]===invite&&paid});
     if(m[2]==='orders')return json({order:m[1]===invite&&existing?summary(existing):null});
    }
    if(p==='/api/orders/'+appId&&existing&&currentOwner===owner)return json(summary(existing));
   }
   if(method==='POST'&&p==='/api/invitations/'+invite+'/orders'&&currentOwner===owner){
    calls.push(['order',req.postDataJSON()]);existing=mode==='cashfree'?cashfreeOrder:rzOrder;return json(existing);
   }
   if(method==='POST'&&p==='/api/orders/'+appId+'/verify-razorpay'&&currentOwner===owner){
    calls.push(['verify',req.postDataJSON()]);paid=true;existing={...rzOrder,status:'paid',entitled:true,entitlementOrderId:appId,checkout:undefined};return json(existing);
   }
   if(method==='POST'&&p==='/api/orders/'+appId&&currentOwner===owner){calls.push(['check',req.postDataJSON()]);return json(summary(existing));}
   unexpected.push(method+' '+p);return json({},404);
  }
  if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort();}
  if(legacyShell&&u.pathname==='/app/'){
   const old=process.env.RAZORPAY_LEGACY_SHELL;
   const html=old?await readFile(resolve(old),'utf8'):(await readFile(resolve(dist,'app/index.html'),'utf8'))
    .replace(/<p id="checkout-provider" class="studio-small" hidden[^>]*><\/p>/,'')
    .replace(' aria-describedby="checkout-provider sandbox-price"','')
    .replace(' aria-describedby="checkout-provider"','');
   assert.ok(!html.includes('id="checkout-provider"'),'legacy shell has no provider paragraph');
   return route.fulfill({status:200,contentType:'text/html',body:html});
  }
  try{let path=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(path===dist||path.startsWith(dist+sep));if((await stat(path)).isDirectory())path=resolve(path,'index.html');return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)});}catch{return route.fulfill({status:404,body:''});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 await page.goto(origin+'/app/',{waitUntil:'domcontentloaded',timeout:30000});
 await page.getByRole('button',{name:'Fictional invitation',exact:true}).click();
 const checkout=page.locator('#checkout'),check=page.locator('#refresh-payment'),provider=page.locator('#checkout-provider');
 return {page,checkout,check,provider,calls,sdk,unexpected,errors,switchAccount:()=>{currentOwner='fictional-second-owner';}};
}
async function start(f){
 await expect(f.checkout.getByRole('button',{name:'Continue to checkout'})).toBeVisible();
 await f.checkout.locator('[name=customerPhone]').fill('9999999999');
 await expect(f.checkout.getByLabel('TEST hosting plan')).toBeVisible();await f.checkout.getByLabel('TEST hosting plan').selectOption(offer.key);
 await f.checkout.getByRole('button',{name:'Continue to checkout'}).click();
}
const finish=f=>{assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.errors,[]);};
const known=async f=>{await expect(f.provider).toBeVisible();await expect(f.provider).toHaveText(contextText);};

test('actual mounted Checkout provider context follows only current explicit server TEST order, including recovery and paid',{timeout:60000},async t=>{
 const f=await fixture(t,'razorpay');await expect(f.provider).toBeHidden();assert.deepEqual(f.sdk,[]);
 await start(f);await f.page.waitForFunction(()=>window.rzOpens===1);await known(f);
 await expect(f.checkout).toBeHidden();await expect(f.page.locator('#publish')).toBeHidden();
 await expect(f.check).toHaveAccessibleDescription(contextText);
 await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 await known(f);assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999',hostingOfferKey:offer.key}],['check',{}]]);
 await f.check.click();const resume=f.checkout.getByRole('button',{name:'Resume existing checkout'});await expect(resume).toBeVisible();await known(f);
 await expect(resume).toHaveAccessibleDescription(/Razorpay · Test mode \(no real charge\).*Existing checkout:/);
 await resume.click();await f.page.waitForFunction(()=>window.rzOpens===2);await known(f);
 await f.page.evaluate(p=>window.rzOptions.handler(p),proof);
 await expect(f.page.locator('#payment-status')).toHaveText('Payment confirmed. You do not need to pay again.');await known(f);
 assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999',hostingOfferKey:offer.key}],['check',{}],['check',{}],['order',{customerPhone:'',resumeOrderId:appId}],['verify',proof]]);assert.deepEqual(f.sdk,['razorpay']);
 // Same account navigates to another orderless invitation: no stale label in a new editor.
 await f.page.getByRole('button',{name:'Other fictional invitation',exact:true}).click();await expect(f.page.locator('#draft-form [name=title]')).toHaveValue('Other fictional invitation');await expect(f.provider).toBeHidden();await expect(f.provider).toHaveText('');
 await f.page.getByRole('button',{name:'Fictional invitation',exact:true}).click();await expect(f.page.locator('#draft-form [name=title]')).toHaveValue('Fictional invitation');await known(f);
 // Existing native focus-triggered verified account replacement hides prior context.
 f.switchAccount();await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(f.page.locator('#editor')).toBeHidden();await expect(f.provider).toBeHidden();
 await expect(f.page.locator('#studio-status')).toHaveText('Your account changed. Only the current account is shown.');finish(f);
});

test('legacy Cashfree and contradictory provider summary do not invent Razorpay context',{timeout:60000},async t=>{
 const f=await fixture(t,'cashfree');await expect(f.provider).toBeHidden();await start(f);
 await f.page.waitForFunction(()=>window.cfLaunch!=null);await expect(f.provider).toBeHidden();await expect(f.provider).toHaveText('');
 assert.deepEqual(f.sdk,['cashfree']);assert.deepEqual(await f.page.evaluate(()=>window.cfLaunch),{mode:'sandbox',paymentSessionId:'fictional-legacy-session',redirectTarget:'_self'});finish(f);
 const mixed=await fixture(t,'mixed-summary');await expect(mixed.checkout.getByRole('button',{name:'Resume existing checkout'})).toBeVisible();await expect(mixed.provider).toBeHidden();await expect(mixed.provider).toHaveText('');assert.deepEqual(mixed.sdk,[]);assert.deepEqual(mixed.calls,[]);finish(mixed);
});

test('previous exact cached shell without provider paragraph still renders existing checkout with new JS',{timeout:60000},async t=>{
 const f=await fixture(t,'razorpay',{legacyShell:true});
 await expect(f.provider).toHaveCount(0);
 await start(f);await f.page.waitForFunction(()=>window.rzOpens===1);
 await expect(f.checkout).toBeHidden();await expect(f.check).toBeVisible();
 await f.page.evaluate(()=>window.rzOptions.modal.ondismiss());
 await expect(f.page.locator('#studio-status')).toHaveText('Checkout closed. Payment isn’t confirmed yet. Check this order before paying.');
 assert.deepEqual(f.calls,[['order',{customerPhone:'9999999999',hostingOfferKey:offer.key}],['check',{}]]);
 assert.deepEqual(f.sdk,['razorpay']);finish(f);
});
