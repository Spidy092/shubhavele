import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {trialStatusFixture} from './fixtures/studio-trial-status-local.mjs';
const dist=resolve(process.env.TRIAL_STATIC_DIST||'dist'),off=resolve(process.env.TRIAL_STATIC_OFF_DIST||'dist-off');
const origin=process.env.TRIAL_LOCAL_ORIGIN||'http://127.0.0.1:48728';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};
const lookup='/api/studio-trial/requests/';
test('actual local app known trial receipt read, historical proposed terms and conservative unavailable state',{timeout:180000},async t=>{
 assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
 assert.doesNotMatch(await readFile(resolve(off,'app/index.html'),'utf8'),/id="trial-receipt-lookup"/);
 assert.match(await readFile(resolve(dist,'app/index.html'),'utf8'),/id="trial-receipt-lookup"/);
 const fixture=await trialStatusFixture(t,{origin});
 const a=await fixture.account('trial-browser-a');
 const stamp=Date.now()-2000,id='fictional-known-receipt',unavailable='fictional-no-terms';
 const insert=async value=>fixture.db.prepare(`INSERT INTO studio_trial_requests
 (id,applicant_id,studio_name,email_verified_at_request,state,auto_promoted,created_at,updated_at)
 VALUES(?,?,?,1,'pending_review',0,?,?)`).bind(value,a.id,'Fictional Studio',stamp,stamp+2).run();
 await insert(id);await insert(unavailable);
 await fixture.db.prepare('INSERT INTO studio_trial_policy_snapshots VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(id,stamp+1,1,7,1000000000,100,1,1,2,stamp,2,stamp,2,stamp,2,stamp,2,stamp,2,stamp).run();
 const rows=async()=>({requests:(await fixture.db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results,policy:(await fixture.db.prepare('SELECT * FROM studio_trial_policy_snapshots ORDER BY request_id').all()).results});
 const before=await rows();let reads=[];const unrelated=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin);
   if(url.pathname.startsWith('/api/')){
    // Do not exercise unrelated paid/owner/operator/invitation operations.
    const permitted=['/api/auth/capabilities','/api/auth/get-session','/api/templates'].includes(url.pathname)||url.pathname.startsWith(lookup);
    if(req.method!=='GET'||!permitted){unrelated.push(req.method+' '+url.pathname);res.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"outside_trial_fixture"}');return}
    if(url.pathname.startsWith(lookup))reads.push(url.pathname);
    const headers=new Headers();for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const response=await fixture.mf.dispatchFetch(origin+req.url,{method:req.method,headers,redirect:'manual'});
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    res.writeHead(response.status,output);res.end(Buffer.from(await response.arrayBuffer()));return;
   }
   const name=decodeURIComponent(url.pathname);let path=resolve(dist,'.'+name);if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(await readFile(path));
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(Number(new URL(origin).port),'127.0.0.1',ok)});
 t.after(()=>new Promise(r=>server.close(r)));
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}});const blocked=[];
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();blocked.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 const root=page.locator('#trial-receipt-lookup'),receipt=page.locator('#trial-lookup-receipt'),input=page.getByLabel('Request ID'),button=page.getByRole('button',{name:'Check request status'});
 await page.goto(origin+'/app/',{waitUntil:'load'});await page.locator('#studio-boot').waitFor({state:'hidden'});assert.equal(await root.isVisible(),false);assert.deepEqual(reads,[]);
 const at=a.cookie.indexOf('=');await context.addCookies([{name:a.cookie.slice(0,at),value:a.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.reload({waitUntil:'load'});await root.waitFor({state:'visible'});assert.deepEqual(reads,[]);
 await input.fill(id);await input.focus();await page.keyboard.press('Enter');await receipt.waitFor({state:'visible'});
 assert.equal(await page.locator('#trial-receipt-heading').evaluate(e=>document.activeElement===e),true);
 assert.equal(await root.locator('[data-trial-field=id]').textContent(),id);
 assert.equal(await root.locator('[data-trial-field=state]').textContent(),'Pending review');
 assert.equal((await root.locator('[data-trial-field=storageBytes]').textContent()).replace(/\D/g,''),'1000000000');
 assert.match(await receipt.textContent(),/Historical proposed limits only, not approved access, available capacity or a production entitlement/);
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});assert.ok(await root.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'receipt section reflow '+width);
  await input.focus();assert.ok(await input.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}));
 }
 await page.setViewportSize({width:390,height:844});
 await input.fill(unavailable);assert.equal(await receipt.isVisible(),false);await button.click();await receipt.waitFor({state:'visible'});
 assert.equal(await page.locator('#trial-policy-unavailable').isVisible(),true);assert.equal(await page.locator('#trial-policy-terms').isVisible(),false);
 await input.fill('fictional-missing');await button.click();await page.locator('#trial-lookup-error').waitFor({state:'visible'});assert.equal(await receipt.isVisible(),false);
 assert.deepEqual(reads,[lookup+id,lookup+unavailable,lookup+'fictional-missing']);
 // A pending local read must not leave the old receipt visible or steal focus.
 await input.fill(id);let release;let hold=new Promise(r=>release=r);const url=origin+lookup+id;
 await page.route(url,async route=>{await hold;await route.continue()});
 try{
  const requested=page.waitForRequest(url);await button.click();await requested;
  assert.equal(await receipt.isVisible(),false);assert.equal(await input.evaluate(e=>e.readOnly),true);
  await page.locator('#show-account').focus();
 }finally{release()}
 await receipt.waitFor({state:'visible'});assert.equal(await page.locator('#show-account').evaluate(e=>document.activeElement===e),true);
 await page.unroute(url);
 // A verified account disappearing while a known-ID read is in flight must
 // conceal that receipt; do not invoke any account mutation or actual logout.
 await input.fill(id);hold=new Promise(r=>release=r);
 await page.route(url,async route=>{await hold;await route.continue()});
 try{
  const requested=page.waitForRequest(url);await button.click();await requested;
  await context.clearCookies();
 }finally{release()}
 await root.waitFor({state:'hidden'});assert.equal(await receipt.isVisible(),false);assert.equal(await input.inputValue(),'');
 await page.unroute(url);
 await page.reload({waitUntil:'load'});await page.locator('#studio-boot').waitFor({state:'hidden'});assert.equal(await root.isVisible(),false);assert.equal(await input.inputValue(),'');
 assert.deepEqual(reads,[lookup+id,lookup+unavailable,lookup+'fictional-missing',lookup+id,lookup+id]);assert.deepEqual(await rows(),before);
 await context.close();
 const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:800}});await nojs.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();blocked.push(route.request().url());return route.abort()});
 const page2=await nojs.newPage();await page2.goto(origin+'/app/');assert.equal(await page2.locator('#trial-receipt-lookup').isVisible(),false);await nojs.close();
 assert.deepEqual(blocked,[]);assert.ok(unrelated.every(x=>x.startsWith('GET ')),JSON.stringify(unrelated));
});
