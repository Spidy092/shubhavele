import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Existing actual compiled ordinary Customer page over loopback HTTP,
// fictional same-owner read DTOs only; no actual identity/payment/order.
const owner={id:'fictional-subscription-loading-owner',email:'subscription-loading@example.invalid',emailVerified:true};
const path='/api/subscription',known={state:'unconfigured',until:null,from:null,periodEndsAt:null};
const dto=new Map([
 ['/api/auth/capabilities',[200,{password:true,google:false}]],
 ['/api/auth/get-session',[200,{user:owner}]],
 ['/api/auth/operator-capabilities',[404,{}]],
 ['/api/save-date/capabilities',[404,{}]],
 ['/api/templates',[200,{invitationCreateIntentVersion:1,templates:[],testSubscriptionsEnabled:true,checkoutEnabled:false,sharedPreviewsEnabled:false}]],
 ['/api/invitations',[200,{ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null}]],
 [path,[200,known]],
]);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
test('Ordinary Account indicates its held subscription check before the actual known empty status',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 assert.ok(process.env.CUSTOMER_SUBSCRIPTION_DIST,'Exact current compiled fixture required');
 const dist=resolve(process.env.CUSTOMER_SUBSCRIPTION_DIST),before=JSON.stringify(known);
 const reads=[],browserReads=[],writes=[],outside=[],unexpected=[],errors=[];
 let origin,browser,ctx,start,open,releaseTimer,released=false,expired=false;
 const arrived=new Promise(r=>{start=r;}),gate=new Promise(r=>{open=r;});
 const release=()=>{if(!released){released=true;clearTimeout(releaseTimer);open();}};
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,origin),p=url.pathname;
  const respond=(status,type,body)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':type,'content-length':body.length,'cache-control':'no-store'});res.end(body);};
  if(req.method!=='GET'){writes.push(req.method+' '+p);respond(405,'text/plain',Buffer.alloc(0));return;}
  if(dto.has(p)&&!url.search){
   reads.push(p);
   if(p===path){
    if(reads.filter(x=>x===path).length!==1){unexpected.push('extra subscription read');respond(503,'application/json',Buffer.from('{}'));return;}
    releaseTimer=setTimeout(()=>{expired=true;release();},10000);
    start();await gate;
   }
   const [status,body]=dto.get(p);respond(status,'application/json',Buffer.from(JSON.stringify(body)));return;
  }
  if(url.search||p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));return;}
  try{const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));respond(200,mime[extname(file)],await readFile(file));}
  catch{unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));}
 });
 t.after(async()=>{
  release();
  const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  for(const rows of [outside,writes,unexpected,errors])await close(()=>assert.deepEqual(rows,[]));
  if(failures.length)throw new AggregateError(failures,'Lab fixture cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p.startsWith('/api/'))browserReads.push(p);
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const account=page.locator('#account'),status=page.locator('#subscription-status'),orders=page.locator('#account-orders'),message=page.locator('#orders-message'),load=page.locator('#orders-load');
 const doc=await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal(doc.status(),200);
 await expect(page.locator('#workspace')).toBeVisible();await expect(page.locator('#invite-list')).toContainText('No invitations yet.');
 await expect(account).toBeHidden();await expect(status).toBeHidden();
 assert.equal(reads.includes(path),false);
 const response=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='GET');
 await page.locator('#show-account').press('Enter');
 let timer;
 try{await Promise.race([arrived,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Existing subscription read not observed')),5000);})]);}
 finally{clearTimeout(timer);}
 await expect(account).toBeVisible();await expect(page.locator('#account-email')).toHaveText(owner.email);
 await expect(load).toHaveText('View orders');await expect(load).toBeEnabled();await expect(orders.locator('li')).toHaveCount(0);
 await expect(message).toHaveText('');
 // Actual request arrived; keep it held through two browser frames.
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const held={visible:await status.isVisible(),text:await status.textContent(),role:await status.getAttribute('role'),reads:[...reads],browserReads:[...browserReads],released,expired};
 t.diagnostic('SUBSCRIPTION_CHECK_HELD '+JSON.stringify(held));
 assert.equal(held.released,false);assert.equal(held.expired,false);assert.equal(held.role,'status');
 assert.equal(reads.filter(p=>p===path).length,1);
 assert.equal(reads.some(p=>p.startsWith('/api/account/orders')),false);
 release();const receipt=await response;assert.equal(receipt.status(),200);assert.deepEqual(await receipt.json(),known);
 await expect(status).toBeVisible();await expect(status).toContainText('TEST subscription');await expect(status).toContainText('No subscription');await expect(status).toContainText('Invitation hosting is separate.');
 await expect(account).toBeVisible();await expect(load).toHaveText('View orders');await expect(orders.locator('li')).toHaveCount(0);await expect(message).toHaveText('');
 const settled={text:await status.textContent(),reads:[...reads],browserReads:[...browserReads],expired,unchanged:JSON.stringify(known)===before};
 t.diagnostic('SUBSCRIPTION_CHECK_SETTLED '+JSON.stringify(settled));
 assert.equal(settled.expired,false);assert.equal(settled.unchanged,true);
 for(const observed of [reads,browserReads]){
  for(const p of ['/api/auth/capabilities','/api/templates','/api/auth/get-session','/api/invitations',path])assert.equal(observed.filter(x=>x===p).length,1);
  assert.equal(observed.some(p=>p.startsWith('/api/account/orders')),false);
 }
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 // Both real held and settled stages above precede the new pending affordance oracle.
 assert.equal(held.visible,true,'Existing subscription status should be visible during its current read');
 assert.equal(held.text,'Checking subscription status…');
});
