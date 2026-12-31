import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Actual compiled ordinary Account UI; existing synthetic read DTOs only.
// No real accounts, sessions, transactions or writes.
const owner={id:'fictional-subscription-retry-owner',email:'subscription-retry@example.invalid',emailVerified:true};
const origin='http://127.0.0.1:4322';
const known={state:'unconfigured',until:null,from:null,periodEndsAt:null};
const order={orderId:'sample-first',template:'mysuru-royal',amountPaisa:49900,currency:'INR',status:'paid',days:90,hosting:'live',createdAt:Date.UTC(2026,10,30),hostingEndsAt:Date.UTC(2027,1,28)};
const pages=[{orders:[order,{...order,orderId:'sample-pending',template:'naadu',status:'paid_pending',hosting:null,hostingEndsAt:null}],more:true},{orders:[{...order,orderId:'older-sample',hosting:'expired',hostingEndsAt:Date.UTC(2026,3,1)}],more:false}];
assert.ok(process.env.CUSTOMER_SUBSCRIPTION_DIST,'Use exact current compiled fixture');
const dist=resolve(process.env.CUSTOMER_SUBSCRIPTION_DIST);
test('Ordinary Account bounded explicit retry preserves Page2 and rejects a stale response',{timeout:80000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const before=JSON.stringify({known,pages}),reads=[],writes=[],outside=[],unexpected=[],errors=[],orderReads=[],subscriptions=[];
 let browser,ctx,releaseRetry,finishHeld;
 const heldFinished=new Promise(resolve=>{finishHeld=resolve;});
 const retryGate=new Promise(resolve=>{releaseRetry=resolve;});
 t.after(async()=>{releaseRetry();const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());for(const a of [writes,outside,unexpected,errors])await close(()=>assert.deepEqual(a,[]));if(failures.length)throw new AggregateError(failures,'Ordinary account diagnostic cleanup');});
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p.startsWith('/api/'))reads.push(p+u.search);
  if(p==='/api/account/orders'&&['?page=0','?page=1'].includes(u.search)){const n=Number(u.searchParams.get('page'));orderReads.push(n);return json(pages[n]);}
  if(!u.search){
   if(p==='/api/auth/capabilities')return json({password:true,google:false});
   if(p==='/api/auth/get-session')return json({user:owner});
   if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
   if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[],testSubscriptionsEnabled:true,checkoutEnabled:false,sharedPreviewsEnabled:false});
   if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null});
   if(p==='/api/subscription'){
    const attempt=subscriptions.length+1,status=attempt===1?503:200;
    subscriptions.push(status);
    if(attempt>4)unexpected.push('extra subscription read');
    if(attempt===2){
     await retryGate;
     // This once-held response differs from the current known confirmation.
     try{await json({state:'cancelled',until:null,from:null,periodEndsAt:null});}
     catch(error){if(!/abort|closed|cancel|invalid interception/i.test(error.message))unexpected.push(error.message);}
     finally{finishHeld();}
     return;
    }
    return json(status===503?{}:known,status);
   }
  }
  if(p.startsWith('/api/')){unexpected.push('GET '+p+u.search);return json({},404);}
  if(u.search||p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}catch{unexpected.push('missing static '+p);return route.abort();}
 });

 await page.goto(origin+'/app/');
 const account=page.locator('#account'),open=page.locator('#show-account'),close=account.getByRole('button',{name:'Close',exact:true}),status=page.locator('#subscription-status'),retry=page.locator('#subscription-retry'),rows=page.locator('#account-orders li'),message=page.locator('#orders-message'),load=page.locator('#orders-load'),back=page.locator('#orders-back'),next=page.locator('#orders-next');
 await expect(page.locator('#workspace')).toBeVisible();await expect(account).toBeHidden();await expect(retry).toBeHidden();await expect(page.locator('#invite-list')).toContainText('No invitations yet.');
 assert.deepEqual(subscriptions,[]);assert.deepEqual(orderReads,[]);
 await open.focus();await open.press('Enter');await expect(account).toBeVisible();await expect(page.locator('#account-email')).toHaveText(owner.email);
 await expect(status).toHaveText('Subscription status unavailable.');
 await expect(retry).toBeVisible();await expect(retry).toBeEnabled();await expect(retry).toHaveAccessibleName('Retry subscription status');
 await expect(load).toHaveText('View orders');await expect(load).toBeEnabled();await expect(rows).toHaveCount(0);
 assert.deepEqual(subscriptions,[503]);assert.deepEqual(orderReads,[]);
 await load.press('Enter');await expect(message).toHaveText('Page 1');await expect(rows).toHaveCount(2);
 await expect(rows.first()).toContainText('sample-first');await expect(rows.last()).toContainText('sample-pending');await expect(next).toBeVisible();
 await next.press('Enter');await expect(message).toHaveText('Page 2');await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText('older-sample');await expect(back).toBeVisible();await expect(next).toBeHidden();
 const snapshot=async()=>({accountVisible:await account.isVisible(),status:await status.textContent(),retryVisible:await retry.isVisible(),statusFocused:await status.evaluate(e=>document.activeElement===e),rowText:await rows.allTextContents(),pageText:await message.textContent(),previous:await back.isVisible(),next:await next.isVisible(),loadText:await load.textContent(),reads:[...reads],orders:[...orderReads],subscriptions:[...subscriptions],writes:writes.length});
 const loaded=await snapshot();t.diagnostic('SUBSCRIPTION_RETRY_BEFORE '+JSON.stringify(loaded));
 assert.deepEqual(orderReads,[0,1]);assert.deepEqual(subscriptions,[503]);
 const assertPreserved=async()=>{await expect(account).toBeVisible();await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText('older-sample');await expect(message).toHaveText('Page 2');await expect(back).toBeVisible();await expect(next).toBeHidden();await expect(load).toHaveText('Refresh orders');assert.deepEqual(await rows.allTextContents(),loaded.rowText);assert.deepEqual(orderReads,[0,1]);};
 // The actual Retry control is now the explicit customer action. Hold only
 // its fictional second response long enough to inspect the ordinary UI.
 await retry.focus();await expect(retry).toBeFocused();await retry.press('Enter');
 await expect.poll(()=>subscriptions.length).toBe(2);
 await expect(status).toHaveText('Checking subscription status…');await expect(status).toBeFocused();await expect(retry).toBeHidden();await assertPreserved();
 const held=await snapshot();t.diagnostic('SUBSCRIPTION_RETRY_HELD_INITIAL '+JSON.stringify({...held,secondScheduledStatus:200,secondResponseHeld:true}));
 // The existing ordinary account order GET has a 10s read deadline.
 // Exercise the explicit retry recovery within a bounded observation window.
 await expect(retry).toBeVisible({timeout:15000});
 await expect(retry).toBeEnabled();
 await expect(status).toHaveText('Subscription status unavailable.');
 await expect(status).toBeFocused();
 await assertPreserved();
 assert.deepEqual(reads,[...loaded.reads,'/api/subscription']);
 assert.deepEqual(subscriptions,[503,200]); // No automatic retry.
 await retry.focus();await retry.press('Enter');
 await expect.poll(()=>subscriptions.length).toBe(3);
 await expect(status).toContainText('No subscription');
 await expect(status).toContainText('Invitation hosting is separate.');
 await expect(status).toBeFocused();await expect(retry).toBeHidden();await assertPreserved();
 releaseRetry();await heldFinished;
 await page.waitForTimeout(250);
 // Late obsolete content must not repaint the current response.
 await expect(status).toContainText('No subscription');
 await expect(status).not.toContainText('Cancelled');
 await assertPreserved();
 assert.deepEqual(subscriptions,[503,200,200]);
 assert.deepEqual(reads,[...loaded.reads,'/api/subscription','/api/subscription']);
 assert.equal(JSON.stringify({known,pages}),before);
 await expect(page.locator('#account-email')).toHaveText(owner.email);await expect(page.locator('#editor')).toBeHidden();
 // Explicit normal Close still intentionally resets order presentation; this
 // is not a general account-state retention or change to that behavior.
 await close.focus();await close.press('Enter');await expect(account).toBeHidden();await expect(open).toBeFocused();await expect(rows).toHaveCount(0);
 await expect(message).toHaveText('');await expect(back).toBeHidden();await expect(next).toBeHidden();await expect(load).toHaveText('View orders');await expect(retry).toBeHidden();
 const closed=await snapshot();t.diagnostic('SUBSCRIPTION_RETRY_CLOSED '+JSON.stringify(closed));
 assert.deepEqual(reads,[...loaded.reads,'/api/subscription','/api/subscription']);assert.deepEqual(orderReads,[0,1]);assert.deepEqual(subscriptions,[503,200,200]);assert.equal(JSON.stringify({known,pages}),before);
 // A normal fresh Account read remains successful.
 await open.press('Enter');await expect(account).toBeVisible();await expect(status).toContainText('No subscription');await expect(retry).toBeHidden();assert.deepEqual(subscriptions,[503,200,200,200]);assert.deepEqual(orderReads,[0,1]);
 await close.press('Enter');await expect(account).toBeHidden();
 for(const p of ['/api/auth/capabilities','/api/templates','/api/auth/get-session','/api/invitations'])assert.equal(reads.filter(x=>x===p).length,1);
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});
