import { expect, test, type Request } from '@playwright/test';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';

// Existing ordinary Customer compiled shell, prior account-history fictional
// intercepted DTOs. No actual owner, receipt, backend, financial or write action.
const origin='http://127.0.0.1:4322';
const owner={id:'sample-account',email:'tara@example.invalid',emailVerified:true};
const order={orderId:'shv_00000000000000000000000000000001',template:'mysuru-royal',amountPaisa:49900,
 currency:'INR',status:'paid',days:90,hosting:'live',createdAt:Date.UTC(2026,10,30),hostingEndsAt:Date.UTC(2027,1,28)};
const earlier={...order,orderId:'older-sample',hosting:'expired',hostingEndsAt:Date.UTC(2026,3,1)};
const obsolete={...earlier,orderId:'late-obsolete-sample'};
const deferred=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>resolve=r);return {promise,resolve};};
const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata',viewport:{width:390,height:844},
 browserName:'chromium',channel:'chromium',launchOptions:{executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']}});

test('held order history page has bounded explicit same-page recovery and ignores the late obsolete read',async({page})=>{
 test.setTimeout(45000);expect(process.env.LOCAL_CHROMIUM).toBeTruthy();
 const dist=resolve(process.env.ORDER_HISTORY_DIST||'dist');
 const files=new Set((await readdir(dist,{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>resolve(e.parentPath,e.name)));
 const attempts:string[]=[],unexpected:string[]=[],errors:string[]=[];
 const held=deferred(),release=deferred(),routeDone=deferred(),oldDone=deferred();
 let oldRequest:Request|undefined,oldResult='',oldFulfillError='';
 const routes:Record<string,unknown>={
  '/api/auth/get-session':{user:owner},'/api/auth/capabilities':{password:true,google:false},
  '/api/templates':{templates:[],testSubscriptionsEnabled:true},
  '/api/invitations':{ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null},
  '/api/subscription':{state:'active',until:Date.UTC(2027,2,14),periodEndsAt:Date.UTC(2027,1,14)}
 };
 page.on('pageerror',e=>errors.push(e.message));
 page.on('requestfailed',r=>{if(r===oldRequest){oldResult='failed';oldDone.resolve();}});
 page.on('requestfinished',r=>{if(r===oldRequest){oldResult='finished';oldDone.resolve();}});
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  if(u.origin!==origin||m!=='GET'){unexpected.push(m+' '+u.origin+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/account/orders'){
   attempts.push(u.search);
   if(u.search==='?page=0'&&attempts.length===1)return route.fulfill({json:{orders:[order],more:true}});
   if(u.search==='?page=1'&&attempts.length===2){
    oldRequest=req;held.resolve();await release.promise;
    try{if(oldResult!=='failed')await route.fulfill({json:{orders:[obsolete],more:true}});}
    catch(e){oldFulfillError=String(e);}finally{routeDone.resolve();}
    return;
   }
   if(u.search==='?page=1'&&attempts.length===3)return route.fulfill({json:{orders:[earlier],more:false}});
   unexpected.push('unexpected order read '+u.search);return route.fulfill({status:404,json:{}});
  }
  if(p in routes)return route.fulfill({json:routes[p]});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return route.fulfill({status:404,json:{}});
  const f=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));
  if(!files.has(f)||!mime[extname(f)]||!/^\/(app|_astro)\//.test(p)){
   unexpected.push('unexpected static/API '+p);return route.abort();
  }
  return route.fulfill({contentType:mime[extname(f)],body:await readFile(f)});
 });
 try{
  await page.goto(origin+'/app/');await page.locator('#show-account').press('Enter');
  await expect(page.locator('#account-email')).toHaveText(owner.email);
  await expect(page.locator('#subscription-status')).toContainText('TEST subscription');
  const load=page.locator('#orders-load'),status=page.locator('#orders-message'),rows=page.locator('#account-orders li'),next=page.locator('#orders-next'),back=page.locator('#orders-back');
  await load.press('Enter');await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText(order.orderId);await expect(next).toBeVisible();
  await next.press('Enter');await held.promise;await expect(status).toHaveText('Loading orders…');
  await expect(status).toBeFocused();await expect(rows).toHaveCount(0);
  // Deliberately hold response headers for 12s, two seconds beyond the existing
  // ordinary read-recovery 10s pattern, not an arbitrary DOM-readiness sleep.
  await page.waitForTimeout(12000);
  const bounded={status:await status.innerText(),button:await load.innerText(),back:await back.isVisible(),focused:await status.evaluate(e=>document.activeElement===e)};
  expect(attempts).toEqual(['?page=0','?page=1']);await expect(rows).toHaveCount(0);
  // Existing explicit control is the same DOM element even if the old product
  // wrongly still labels it Refresh. Record that failure after testing recovery.
  await load.press('Enter');await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText(earlier.orderId);
  await expect(status).toHaveText('Page 2');await expect(next).toBeHidden();await expect(back).toBeVisible();
  expect(attempts).toEqual(['?page=0','?page=1','?page=1']);
  release.resolve();await routeDone.promise;await oldDone.promise;
  if(oldFulfillError)expect(oldResult).toBe('failed');
  await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText(earlier.orderId);
  await expect(rows.first()).not.toContainText(obsolete.orderId);await expect(status).toHaveText('Page 2');await expect(next).toBeHidden();
  await expect(page.locator('#account-email')).toHaveText(owner.email);
  expect(attempts).toEqual(['?page=0','?page=1','?page=1']);expect(unexpected).toEqual([]);expect(errors).toEqual([]);
  console.log('ORDER_HISTORY_READ_OBSERVATIONS '+JSON.stringify({bounded,attempts,oldResult,oldFulfillRejected:Boolean(oldFulfillError),currentRow:earlier.orderId,unexpected,errors}));
  expect(bounded).toEqual({status:'Couldn’t load page 2. Try again.',button:'Retry',back:true,focused:true});
 }finally{release.resolve();}
});

// Real local HTTP streaming, not delayed route.fulfill (which would hold
// headers and body together). Only the one exact fictional GET is continued
// to loopback; the actual app, all other DTOs and the recovery read are still
// intercepted. Neither case connects to a real account or finance endpoint.
async function streamedOrderHistory(page:import('@playwright/test').Page,statusCode:200|401){
 const {createServer}=await import('node:http');
 const dist=resolve(process.env.ORDER_HISTORY_DIST||'dist');
 const files=new Set((await readdir(dist,{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>resolve(e.parentPath,e.name)));
 const requests:string[]=[],unexpected:string[]=[],errors:string[]=[];
 let sessionReads=0,streamReads=0,headersSent=false,streamClosed=false,serverResponse:import('node:http').ServerResponse|undefined;
 let oldResult='',oldRequest:Request|undefined;
 const streamStarted=deferred(),oldSettled=deferred();
 const server=createServer((req,res)=>{
  if(req.method!=='GET'||req.url!=='/api/account/orders?page=1'||streamReads!==0){unexpected.push('unexpected loopback '+req.method+' '+req.url);res.writeHead(404).end();return;}
  streamReads++;serverResponse=res;
  res.on('close',()=>{streamClosed=true;});
  res.writeHead(statusCode,{'content-type':'application/json','cache-control':'no-store'});
  res.flushHeaders();res.write(statusCode===200?' {"orders":[':'{"error":');
  headersSent=res.headersSent;streamStarted.resolve();
  // No end until cleanup, or the browser actually closes its own read.
 });
 await new Promise<void>((r,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>r());});
 const address=server.address();if(!address||typeof address==='string')throw Error('Missing loopback fixture port');
 const local=`http://127.0.0.1:${address.port}`;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('requestfailed',r=>{if(r===oldRequest){oldResult='failed';oldSettled.resolve();}});
 page.on('requestfinished',r=>{if(r===oldRequest){oldResult='finished';oldSettled.resolve();}});
 try{
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
   if(u.origin!==local||m!=='GET'){unexpected.push(m+' '+u.origin+p);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
   if(p==='/api/account/orders'){
    requests.push(u.search);
    if(u.search==='?page=0'&&requests.length===1)return route.fulfill({json:{orders:[order],more:true}});
    if(u.search==='?page=1'&&requests.length===2){oldRequest=req;return route.continue();}
    if(statusCode===200&&u.search==='?page=1'&&requests.length===3)return route.fulfill({json:{orders:[earlier],more:false}});
    unexpected.push('unexpected order read '+u.search);return route.fulfill({status:404,json:{}});
   }
   if(p==='/api/auth/get-session'){sessionReads++;return statusCode===401&&headersSent?route.fulfill({contentType:'application/json',body:'null'}):route.fulfill({json:{user:owner}});}
   if(p==='/api/auth/capabilities')return route.fulfill({json:{password:true,google:false}});
   if(p==='/api/templates')return route.fulfill({json:{templates:[],testSubscriptionsEnabled:true}});
   if(p==='/api/invitations')return route.fulfill({json:{ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null}});
   if(p==='/api/subscription')return route.fulfill({json:{state:'active',until:Date.UTC(2027,2,14),periodEndsAt:Date.UTC(2027,1,14)}});
   if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return route.fulfill({status:404,json:{}});
   const f=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));
   if(!files.has(f)||!mime[extname(f)]||!/^\/(app|_astro)\//.test(p)){unexpected.push('unexpected static/API '+p);return route.abort();}
   return route.fulfill({contentType:mime[extname(f)],body:await readFile(f)});
  });
  await page.goto(local+'/app/');await page.locator('#show-account').press('Enter');
  await expect(page.locator('#account-email')).toHaveText(owner.email);await expect(page.locator('#subscription-status')).toContainText('TEST subscription');
  const load=page.locator('#orders-load'),status=page.locator('#orders-message'),rows=page.locator('#account-orders li'),next=page.locator('#orders-next'),back=page.locator('#orders-back');
  await load.press('Enter');await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText(order.orderId);await expect(next).toBeVisible();
  const initialSessionReads=sessionReads;
  const response=page.waitForResponse(r=>r.url()===local+'/api/account/orders?page=1');
  await next.press('Enter');await streamStarted.promise;
  const headers=await response;expect(headers.status()).toBe(statusCode);expect(headers.headers()['content-type']).toContain('application/json');
  expect(headersSent).toBe(true);expect(serverResponse?.writableEnded).toBe(false);expect(streamReads).toBe(1);
  if(statusCode===200){
   await expect(status).toHaveText('Loading orders…');await expect(status).toBeFocused();await expect(rows).toHaveCount(0);
   await page.waitForTimeout(12000);
   expect(requests).toEqual(['?page=0','?page=1']);await expect(rows).toHaveCount(0);
   await expect(status).toHaveText('Couldn’t load page 2. Try again.');await expect(load).toHaveText('Retry');await expect(back).toBeVisible();await expect(status).toBeFocused();
   await oldSettled.promise;expect(oldResult).toBe('failed');
   await load.press('Enter');await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText(earlier.orderId);await expect(status).toHaveText('Page 2');await expect(next).toBeHidden();
   expect(requests).toEqual(['?page=0','?page=1','?page=1']);expect(sessionReads).toBe(initialSessionReads);
  }else{
   // Known 401 must take the existing ordinary session recheck path before
   // the 10-second deadline or any complete JSON response could arrive.
   await expect(page.locator('#auth')).toBeVisible({timeout:5000});await expect(page.locator('#account')).toBeHidden();
   await expect(rows).toHaveCount(0);await expect(page.locator('#account-email')).toHaveText('');await expect(page.locator('#subscription-status')).toHaveText('');
   expect(sessionReads).toBe(initialSessionReads+1);expect(requests).toEqual(['?page=0','?page=1']);
  }
  expect(serverResponse?.writableEnded).toBe(false);expect(unexpected).toEqual([]);expect(errors).toEqual([]);
  console.log('ORDER_HISTORY_STREAM_OBSERVATIONS '+JSON.stringify({statusCode,headersSent,bodyEnded:serverResponse?.writableEnded,streamClosed,oldResult,requests,initialSessionReads,sessionReads,unexpected,errors}));
 }finally{
  // Release only this local synthetic stream and guarantee fixture cleanup.
  serverResponse?.destroy();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));
 }
}
test('order history bounds a successful streamed JSON body and retries only explicitly',async({page})=>{
 test.setTimeout(45000);await streamedOrderHistory(page,200);
});
test('order history preserves an already known 401 before its held JSON body completes',async({page})=>{
 test.setTimeout(45000);await streamedOrderHistory(page,401);
});
