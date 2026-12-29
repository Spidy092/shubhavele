import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {emptyInvitation,INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';

// Actual locally compiled Studio page; all receipts/accounts/provider interactions fictional.
const dist=resolve(process.env.RAZORPAY_STATIC_DIST||'dist');
const origin='http://127.0.0.1:19995',owner='fictional-test-owner',invite='fictional-invitation';
const appId='shv_'+'b'.repeat(32),rpId='order_FictionalTeam',keyId='rzp_test_FictionalTeam';
const price={amountPaisa:19900,currency:'INR'},expiresAt=Date.now()+600000,offer={key:'fictional-test-offer',days:30};
const active={orderId:appId,invitationId:invite,revisionId:'fictional-revision',status:'active',entitled:false,entitlementOrderId:null,duplicateCapture:false,expiresAt,...price,paymentProvider:'razorpay',paymentMode:'test',paymentSessionId:null,checkout:{provider:'razorpay',mode:'test',keyId,providerOrderId:rpId,...price}};
const paid={...active,status:'paid',checkout:null};
const proof={razorpay_order_id:rpId,razorpay_payment_id:'pay_FictionalTeam',razorpay_signature:'b'.repeat(64)};
const rzScript='window.Razorpay=class {constructor(options){window.rzOptions=options} on(){} open(){window.rzOpens=(window.rzOpens||0)+1}};';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const draft={...emptyInvitation('classic-ivory'),title:'Fictional invitation',celebrants:'Synthetic A & B'};
const row={id:invite,title:draft.title,version:1,draft};
const secondOwner='fictional-second-owner',secondInvite='fictional-second-invitation';
const secondDraft={...draft,title:'Second fictional invitation'};
const secondRow={id:secondInvite,title:secondDraft.title,version:1,draft:secondDraft};
const receiptText='TEST capture verified. No real charge. Public invitation is unavailable.';
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>await browser?.close());
async function fixture(t,{marker=true,initialOrder=null,publication={state:'not-published',entitled:false,url:null,publicPath:null},signedIn=true,returned=false,createdOrder=active}={}){
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 let order=initialOrder,loggedIn=signedIn,currentOwner=owner,currentPublication=publication,catalogueOverride=null,releaseCatalogue;
 const mutations=[],unexpected=[],errors=[],sdk=[],catalogue=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.href==='https://checkout.razorpay.com/v1/checkout.js'){sdk.push('razorpay');return route.fulfill({status:200,contentType:'text/javascript',body:rzScript});}
  if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/brand/')||p.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(p.startsWith('/api/')){
   if(method==='GET'){
    if(p==='/api/auth/capabilities')return json({password:true,google:false});
    if(p==='/api/auth/get-session')return json({user:loggedIn?{id:currentOwner,email:'fictional@example.invalid',emailVerified:true}:null});
    if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
    if(p==='/api/templates'){
     catalogue.push(loggedIn);
     const override=catalogueOverride;
     if(override==='pending'){await new Promise(resolve=>{releaseCatalogue=resolve;});}
     const current=catalogueOverride;
     if(current==='503')return json({},503);
     if(current==='204')return route.fulfill({status:204});
     if(current==='empty')return json({});
     if(current==='ordinary')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:true,paymentCheckEnabled:true,sandboxPrice:price,hostingOffer:offer,sharedPreviewsEnabled:true});
     if(current==='team')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:true,paymentCheckEnabled:true,sandboxPrice:price,hostingOffer:offer,sharedPreviewsEnabled:true,teamTestCheckoutOnly:true});
     return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:loggedIn,paymentCheckEnabled:loggedIn,sandboxPrice:loggedIn?price:null,hostingOffer:loggedIn?offer:null,sharedPreviewsEnabled:true,...(loggedIn&&marker!==null?{teamTestCheckoutOnly:marker}:{})});
    }
    const selected=currentOwner===owner?row:secondRow;
    if(p==='/api/invitations'&&loggedIn)return json({ownerId:currentOwner,invitations:[selected]});
    if(p==='/api/invitations/'+selected.id&&loggedIn)return json({invitation:selected});
    if(p==='/api/invitations/'+selected.id+'/publication'&&loggedIn)return json(currentPublication);
    if(p==='/api/invitations/'+selected.id+'/orders'&&loggedIn)return json({order});
    if(p==='/api/invitations/'+selected.id+'/previews'&&loggedIn)return json({previews:[]});
    if(p==='/api/orders/'+appId&&loggedIn&&order)return json(order);
   }
   if(method==='POST'&&p==='/api/auth/sign-in/email'){loggedIn=true;return json({user:{id:owner}});}
   if(method==='POST'&&p==='/api/invitations/'+invite+'/orders'&&loggedIn){
    mutations.push(['order',req.postDataJSON()]);order=createdOrder;return json(order);
   }
   if(method==='POST'&&p==='/api/orders/'+appId+'/verify-razorpay'&&loggedIn){
    mutations.push(['verify',req.postDataJSON()]);order=paid;return json(order);
   }
   if(method==='POST'&&p==='/api/orders/'+appId&&loggedIn){mutations.push(['check',req.postDataJSON()]);return json(order);}
   unexpected.push(method+' '+p);return json({},404);
  }
  if(method!=='GET'){unexpected.push(method+' '+p);return route.abort();}
  try{let path=resolve(dist,'.'+decodeURIComponent(p));assert.ok(path===dist||path.startsWith(dist+sep));if((await stat(path)).isDirectory())path=resolve(path,'index.html');return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)});}catch{return route.fulfill({status:404,body:''});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 await page.goto(origin+'/app/'+(returned?'?order_id='+appId:''),{waitUntil:'domcontentloaded',timeout:30000});
 if(!signedIn){
  await page.locator('#auth-form [name=email]').fill('fictional@example.invalid');
  await page.locator('#auth-form [name=password]').fill('fictional-password-only');
  await page.locator('#auth-submit').click();
 }
 if(!returned)await page.getByRole('button',{name:'Fictional invitation',exact:true}).click();
 await expect(page.locator('#draft-form [name=title]')).toHaveValue(draft.title);
 return {page,mutations,unexpected,errors,sdk,catalogue,
  changeAccount(){currentOwner=secondOwner;order={...paid,orderId:'shv_'+'c'.repeat(32),invitationId:secondInvite};currentPublication={state:'live',entitled:true,url:'/i/fictional-second-public/',qrAvailable:true};catalogueOverride='pending';},
  catalogueResponse(value){catalogueOverride=value;releaseCatalogue?.();releaseCatalogue=null;}};
}
async function assertTeam(f){
 const p=f.page;
 await expect(p.locator('#sharing-title')).toHaveText('Team TEST checkout');
 await expect(p.locator('#publishing-heading')).toHaveText('TEST payment check');
 await expect(p.locator('#publication-status')).toHaveText(/Team TEST checkout only/);
 for(const id of ['#publish','#refresh-publication','#share-preview','#review-publication-correction','#publication-correction','#returned-publishing-summary'])await expect(p.locator(id)).toBeHidden();
 await expect(p.locator('#publication-link a[href*="/qr"]')).toHaveCount(0);
 await expect(p.locator('#publication-link a[href^="/i/"]')).toHaveCount(0);
 await expect(p.locator('#publication-link [data-action=copy]')).toHaveCount(0);
 await expect(p.locator('#private-preview')).toBeVisible();
}
function finish(f){assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.errors,[]);}

test('verified team TEST same Studio fresh login and inert SDK receipt, no publishing or sharing',{timeout:60000},async t=>{
 const f=await fixture(t,{signedIn:false});const p=f.page;
 assert.deepEqual(f.catalogue,[false,true]);await assertTeam(f);
 await expect(p.locator('#checkout')).toBeVisible();
 await p.locator('#checkout [name=customerPhone]').fill('9999999999');
 await p.locator('#hosting-plan').selectOption(offer.key);
 await p.locator('#checkout button').click();
 await p.waitForFunction(()=>window.rzOpens===1);
 await p.evaluate(data=>window.rzOptions.handler(data),proof);
 await expect(p.locator('#payment-status')).toHaveText(receiptText);await assertTeam(f);
 await expect(p.locator('#checkout')).toBeHidden();await expect(p.locator('#refresh-payment')).toBeHidden();
 await expect(p.getByRole('link',{name:'Preview checkout version (private)'})).toBeVisible();
 assert.deepEqual(f.mutations,[['order',{customerPhone:'9999999999',hostingOfferKey:offer.key}],['verify',proof]]);
 assert.deepEqual(f.sdk,['razorpay']);
 // Native studio handlers also refuse programmatically activated hidden controls.
 await p.evaluate(()=>{document.getElementById('publish').click();document.getElementById('share-preview').dispatchEvent(new Event('submit',{cancelable:true}));});
 await expect(p.locator('#payment-status')).toHaveText(receiptText);
 assert.deepEqual(f.mutations,[['order',{customerPhone:'9999999999',hostingOfferKey:offer.key}],['verify',proof]]);
 finish(f);
});

test('team returned paid receipt remains private even with contradictory publication and entitlement fields',{timeout:60000},async t=>{
 const contradictory={state:'live',entitled:true,url:'/i/fictional-public-id/',publicPath:'/i/fictional-public-id/',qrAvailable:true};
 const f=await fixture(t,{initialOrder:paid,publication:contradictory,returned:true});
 await expect(f.page.locator('#payment-status')).toHaveText(receiptText);await assertTeam(f);
 assert.deepEqual(f.sdk,[]);assert.deepEqual(f.mutations,[]);finish(f);
 const invalid=await fixture(t,{initialOrder:{...paid,entitled:true,entitlementOrderId:appId},publication:contradictory});
 await expect(invalid.page.locator('#payment-status')).toHaveText('TEST payment status is not confirmed. Check the same order before trying again.');
 await expect(invalid.page.locator('#refresh-payment')).toBeVisible();await assertTeam(invalid);
 assert.deepEqual(invalid.sdk,[]);assert.deepEqual(invalid.mutations,[]);finish(invalid);
});

test('non-team ordinary paid, absent or non-boolean feature retains existing publishing/private flow',{timeout:60000},async t=>{
 for(const marker of [null,false,'true']){
  const f=await fixture(t,{marker,initialOrder:{...paid,entitled:true,entitlementOrderId:appId},publication:{state:'not-published',entitled:true}});
  await expect(f.page.locator('#payment-status')).toHaveText('Payment confirmed. You do not need to pay again.');
  await expect(f.page.locator('#sharing-title')).toHaveText('Share and publish');
  await expect(f.page.locator('#publishing-heading')).toHaveText('Permanent link');
  await expect(f.page.locator('#publish')).toBeVisible();await expect(f.page.locator('#share-preview')).toBeVisible();
  await expect(f.page.locator('#private-preview')).toBeVisible();
  assert.deepEqual(f.sdk,[]);assert.deepEqual(f.mutations,[]);finish(f);
 }
});

async function assertHeld(f){
 const p=f.page;
 await expect(p.locator('#publishing-heading')).toHaveText('Checkout status unavailable');
 await expect(p.locator('#publication-status')).toHaveText(/availability could not be confirmed/);
 for(const id of ['#checkout','#refresh-payment','#publish','#refresh-publication','#share-preview','#review-publication-correction','#returned-publishing-summary'])await expect(p.locator(id)).toBeHidden();
 await expect(p.locator('#publication-link [data-action=copy]')).toHaveCount(0);
 await expect(p.locator('#publication-link a[href*="/qr"]')).toHaveCount(0);
 await expect(p.locator('#private-preview')).toBeVisible();
}

test('same browser account transition and delayed 503/204/empty catalogue cannot reuse previous ordinary capabilities',{timeout:60000},async t=>{
 const f=await fixture(t,{marker:false,initialOrder:{...paid,entitled:true,entitlementOrderId:appId},publication:{state:'live',entitled:true,url:'/i/fictional-public-id/',qrAvailable:true}});
 const p=f.page;await expect(p.locator('#publish')).toBeVisible();await expect(p.locator('#share-preview')).toBeVisible();
 f.changeAccount();await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect.poll(()=>f.catalogue.length).toBe(2);
 await expect(p.locator('#editor')).toBeHidden();
 f.catalogueResponse('503');
 await p.getByRole('button',{name:secondDraft.title,exact:true}).click();
 await expect(p.locator('#draft-form [name=title]')).toHaveValue(secondDraft.title);
 await assertHeld(f);
 for(const failed of ['204','empty']){
  const next=f.catalogue.length+1;f.catalogueResponse(failed);
  await p.locator('#catalogue-retry').click();await expect.poll(()=>f.catalogue.length).toBe(next);
  await expect(p.locator('#catalogue-retry')).toBeEnabled();await assertHeld(f);
 }
 // A verified valid response for the new account reopens only the team test view.
 f.catalogueResponse('team');await p.locator('#catalogue-retry').click();
 await expect(p.locator('#payment-status')).toHaveText(receiptText);await assertTeam(f);
 // Same established team context must not accept a missing marker as normal public authority.
 f.catalogueResponse('ordinary');await p.evaluate(()=>document.getElementById('catalogue-retry').click());
 await expect(p.locator('#catalogue-retry')).toBeVisible();await assertHeld(f);
 assert.deepEqual(f.sdk,[]);assert.deepEqual(f.mutations,[]);finish(f);
});

test('team refuses wrong provider rather than launching Cashfree or confirming capture',{timeout:60000},async t=>{
 const wrong={...paid,paymentProvider:'cashfree_sandbox',paymentMode:'sandbox',paymentSessionId:'fictional-wrong-session'};
 const f=await fixture(t,{initialOrder:wrong});
 await expect(f.page.locator('#payment-status')).toHaveText('TEST payment status is not confirmed. Check the same order before trying again.');
 await assertTeam(f);assert.deepEqual(f.sdk,[]);assert.deepEqual(f.mutations,[]);finish(f);
 const created=await fixture(t,{createdOrder:{...wrong,status:'active'}}),p=created.page;
 await p.locator('#checkout [name=customerPhone]').fill('9999999999');await p.locator('#hosting-plan').selectOption(offer.key);
 await p.locator('#checkout button').click();
 await expect(p.locator('#studio-status')).toHaveText('Checkout isn’t ready. Check payment status before trying to pay.');
 await assertTeam(created);assert.deepEqual(created.sdk,[]);assert.deepEqual(created.mutations,[['order',{customerPhone:'9999999999',hostingOfferKey:offer.key}]]);finish(created);
});
