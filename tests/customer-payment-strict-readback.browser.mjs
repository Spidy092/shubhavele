import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Actual compiled ordinary browser, fictional owner-scoped readbacks only.
// No real provider, financial operation, payment or guest access.
const dist=resolve(process.env.CUSTOMER_PUBLICATION_STATIC_DIST||'dist'),origin='http://fixture.invalid';
const id='fictional-payment-invitation',orderId='shv_'+'2'.repeat(32),otherOrder='shv_'+'3'.repeat(32);
const user={id:'fictional-owner',name:'Fictional Host',email:'host@example.invalid',emailVerified:true};
const invitation={id,version:1,draft:{templateId:'classic-ivory',title:'Fictional invitation',sections:[]}};
const usual={orderId,invitationId:id,revisionId:'fictional-revision',status:'paid',amountPaisa:10000,currency:'INR',
 expiresAt:Date.now()+3600000,paymentSessionId:null,entitled:true,entitlementOrderId:orderId,duplicateCapture:false};
const noPublication={state:'not-published',publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null,qrAvailable:false};
const retry={kind:'live',work_state:'retry',generation:1,last_error:'publication-infrastructure-error'};
const cases=[
 {name:'same confirmed order',order:usual,entitled:true,heading:'Payment confirmed',payment:'Payment confirmed. You do not need to pay again.',publication:'Payment is confirmed. You do not need to pay again.'},
 {name:'paid without entitlement',order:{...usual,entitled:false,entitlementOrderId:null},entitled:false,heading:'Payment recorded',payment:'Payment is recorded for this order, but the invitation’s entitlement is not confirmed.',publication:''},
 {name:'contradictory capture metadata',order:{...usual,entitlementOrderId:otherOrder,duplicateCapture:false},entitled:true,heading:'Payment status unavailable',payment:'Payment status is unavailable. Check this order before paying.',publication:'This invitation has a hosting entitlement. You do not need to pay again.'},
 ...['creating','active','expired'].map(status=>({name:status+' other entitlement',order:{...usual,status,entitlementOrderId:otherOrder},entitled:true,heading:'Invitation already paid',payment:'This invitation is already paid through another order. This order’s payment is not confirmed.',publication:'This invitation is already paid through another order. This order’s payment is not confirmed. You do not need to pay again.'})),
 {name:'known other-order retry',order:{...usual,status:'superseded',entitlementOrderId:otherOrder},entitled:true,pending:retry,heading:'Invitation already paid',payment:'This invitation is already paid through another order. This order’s payment is not confirmed.',publication:'This invitation is already paid through another order. This order’s payment is not confirmed. Your invitation couldn’t be published yet. Retry the same version without paying again.'},
 {name:'known additional-payment correction',order:{...usual,entitlementOrderId:otherOrder,duplicateCapture:true},entitled:true,pending:{...retry,replaceable:true},checkoutOrderId:otherOrder,heading:'Additional payment recorded',payment:'A payment is recorded for this order. A different order provides this invitation’s hosting entitlement.',publication:'An additional payment is recorded for this order. A different order provides this invitation’s hosting entitlement. A photo in the purchased version is unavailable. After replacing or removing it, review a corrected version. Nothing has been published.'}
];
test('Exact ordinary return/payment/publication words distinguish actual current order and invitation entitlement',{timeout:120000},async t=>{
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());const observations=[];
 for(const c of cases){
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),page=await ctx.newPage(),writes=[],outside=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
   if(p.startsWith('/api/')){
    const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(p==='/api/auth/capabilities')return reply({google:false,password:true});
    if(p==='/api/auth/get-session')return reply({user,session:{}});
    if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:true,sandboxPrice:{amountPaisa:10000,currency:'INR'}});
    if(p==='/api/invitations'){assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(user.id));return reply({ownerId:user.id,invitations:[invitation]});}
    if(p==='/api/orders/'+orderId)return reply(c.order);
    if(p==='/api/invitations/'+id)return reply(invitation);
    if(p==='/api/invitations/'+id+'/orders')return reply({order:c.order});
    if(p==='/api/invitations/'+id+'/previews')return reply({previews:[]});
    if(p==='/api/invitations/'+id+'/publication')return reply({...noPublication,entitled:c.entitled,pending:c.pending??null,...(c.checkoutOrderId?{checkoutOrderId:c.checkoutOrderId}:{})});
    return reply({error:'not_found'},404);
   }
   if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|invitation-list-cards\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
   const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
   try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}catch{return route.abort();}
  });
  try{
   await page.goto(origin+'/app/?order_id='+orderId);
   await expect(page.getByRole('link',{name:'Go to publishing status'})).toBeVisible();
   const heading=await page.locator('#returned-publishing-heading').textContent(),payment=await page.locator('#payment-status').textContent(),publication=await page.locator('#publication-status').textContent(),note=await page.locator('#returned-publishing-note').textContent();
   observations.push({name:c.name,heading,payment,publication,note});
   await expect(page.locator('#checkout')).toBeHidden();
   assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
 t.diagnostic(JSON.stringify(observations));
 for(const [i,c] of cases.entries()){
  const x=observations[i];assert.equal(x.heading,c.heading,c.name);assert.ok(x.payment.includes(c.payment),c.name);assert.equal(x.publication,c.publication,c.name);
  if(c.heading!=='Payment confirmed')assert.ok(x.note.includes(c.payment),c.name);
 }
});
