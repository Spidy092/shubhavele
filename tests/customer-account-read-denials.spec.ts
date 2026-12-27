import {expect,test,type Page} from '@playwright/test';

// Supplemental fictional response fixture, matching #341's already-tested
// account entry; no real identity, request mutation, payment or provider.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-account-denials',email:'fictional-denials@example.invalid',emailVerified:true};
const order={orderId:'shv_00000000000000000000000000000001',template:'mysuru-royal',amountPaisa:49900,
  currency:'INR',status:'paid',days:90,hosting:'live',createdAt:Date.UTC(2026,10,30),hostingEndsAt:Date.UTC(2027,1,28)};
const goodSubscription={state:'active',until:Date.UTC(2027,2,14),periodEndsAt:Date.UTC(2027,1,14)};
function deferred(){let release!:()=>void;const promise=new Promise<void>(r=>{release=r});return {promise,release};}
async function fixture(page:Page){
  let expired=false,subscriptionStatus=200,orderStatus=200,subscription:unknown=goodSubscription;
  let heldSubscription:ReturnType<typeof deferred>|null=null;
  let sessionReads=0,subscriptionReads=0,orderReads=0;
  const unexpected:string[]=[];
  await page.route('**/*',async route=>{
    const request=route.request(),u=new URL(request.url());
    if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
    if(request.method()!=='GET'){unexpected.push(request.method()+' '+u.pathname);return route.abort();}
    if(['image','media'].includes(request.resourceType())||u.pathname.startsWith('/brand/'))return route.abort();
    if(!u.pathname.startsWith('/api/'))return route.continue();
    if(u.pathname==='/api/auth/get-session'){
      sessionReads++;
      return expired?route.fulfill({contentType:'application/json',body:'null'}):route.fulfill({json:{user:owner}});
    }
    if(u.pathname==='/api/auth/capabilities')return route.fulfill({json:{password:true,google:false}});
    if(u.pathname==='/api/templates')return route.fulfill({json:{templates:[],testSubscriptionsEnabled:true}});
    if(u.pathname==='/api/invitations')return route.fulfill({json:{ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null}});
    if(u.pathname==='/api/subscription'){
      subscriptionReads++;const pending=heldSubscription;if(pending)await pending.promise;
      return route.fulfill({status:subscriptionStatus,json:subscriptionStatus===200?subscription:{error:'sign_in_required'}});
    }
    if(u.pathname==='/api/account/orders'){
      orderReads++;
      return route.fulfill({status:orderStatus,json:orderStatus===200?{orders:[order],more:false}:{error:'unavailable'}});
    }
    return route.fulfill({status:404,json:{}});
  });
  return {unexpected,counts:()=>({sessionReads,subscriptionReads,orderReads}),
    expire:()=>{expired=true;subscriptionStatus=401;},denyOrders:()=>{orderStatus=403;},
    holdSubscription:()=>{heldSubscription=deferred();return heldSubscription;},setSubscription:(v:unknown)=>{subscription=v;}};
}
test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});

test('Current subscription 401 clears the account and order rows through existing session revalidation',async({page})=>{
  const f=await fixture(page),held=f.holdSubscription();
  try {
    await page.goto('/app/');
    await page.locator('#show-account').press('Enter');
    await expect.poll(()=>f.counts().subscriptionReads).toBe(1);
    await page.locator('#orders-load').press('Enter');
    await expect(page.locator('#account-orders')).toContainText(order.orderId);
    const prior=f.counts();
    f.expire();held.release();
    await expect(page.locator('#auth')).toBeVisible();
    await expect(page.locator('#account')).toBeHidden();
    await expect(page.locator('#account-orders li')).toHaveCount(0);
    await expect(page.locator('#account-email')).toHaveText('');
    await expect(page.locator('#subscription-status')).toHaveText('');
    await expect(page.locator('#order-history')).toBeHidden();
    expect(f.counts()).toEqual({...prior,sessionReads:prior.sessionReads+1});
    expect(f.unexpected).toEqual([]);
  } finally {held.release();}
});

test('Order 403 is unavailable, not logout, and does not reissue a protected read automatically',async({page})=>{
  const f=await fixture(page);
  await page.goto('/app/');
  await page.locator('#show-account').press('Enter');
  await expect(page.locator('#subscription-status')).toContainText('Active until');
  await expect(page.locator('#subscription-status')).toContainText('An extension is recorded');
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#account-orders')).toContainText(order.orderId);
  const prior=f.counts();f.denyOrders();
  await page.locator('#orders-load').press('Enter');
  await expect(page.locator('#orders-message')).toHaveText('Order history is not available for your account.');
  await expect(page.locator('#account-orders li')).toHaveCount(0);
  await expect(page.locator('#orders-load')).toHaveText('Retry');
  await expect(page.locator('#account')).toBeVisible();
  await expect(page.locator('#account-email')).toHaveText(owner.email);
  await expect(page.locator('#auth')).toBeHidden();
  await expect(page.locator('#subscription-status')).toContainText('Active until');
  expect(f.counts()).toEqual({...prior,orderReads:prior.orderReads+1});
  expect(f.unexpected).toEqual([]);
});

test('Malformed subscription dates and extension are unavailable; explicit no subscription is distinct',async({page})=>{
  const f=await fixture(page);
  const status=page.locator('#subscription-status');
  await page.goto('/app/');
  const versions=[
    {body:{state:'active',until:null,periodEndsAt:Date.UTC(2027,1,1)},label:'Subscription status unavailable',extension:false},
    {body:{state:'scheduled',from:'2027-01-01'},label:'Subscription status unavailable',extension:false},
    {body:{state:'expired',until:8640000000000001},label:'Subscription status unavailable',extension:false},
    {body:{state:'suspended',until:Date.UTC(2027,2,14),periodEndsAt:null},label:'Suspended · term ends',extension:false},
    {body:{state:'active',until:Date.UTC(2027,2,14),periodEndsAt:'2027-01-01'},label:'Active until',extension:false},
    {body:{state:'active',until:Date.UTC(2027,2,14),periodEndsAt:Date.UTC(2027,3,14)},label:'Active until',extension:false},
    {body:{state:'unknown',until:Date.UTC(2027,2,14)},label:'Subscription status unavailable',extension:false},
    {body:{state:'unconfigured'},label:'No subscription',extension:false},
    {body:goodSubscription,label:'Active until',extension:true},
  ];
  for(const entry of versions){
    f.setSubscription(entry.body);
    const prior=f.counts().subscriptionReads;
    await page.locator('#show-account').press('Enter');
    await expect(status).toBeVisible();
    await expect(status).toContainText('TEST subscription');
    await expect(status).toContainText(entry.label);
    await expect(status).not.toContainText(/1970|Invalid Date|NaN|undefined|Invitation hosting ends/);
    await expect(status).toContainText('Invitation hosting is separate.');
    if(entry.extension)await expect(status).toContainText('An extension is recorded');
    else await expect(status).not.toContainText(/Current period ends|extension is recorded/);
    expect(f.counts().subscriptionReads).toBe(prior+1);
    await page.locator('[data-action=close-account]').press('Enter');
    await expect(status).toHaveText('');
  }
  expect(f.counts().orderReads).toBe(0);
  expect(f.unexpected).toEqual([]);
});
