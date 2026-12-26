import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {trialStatusFixture} from './fixtures/studio-trial-status-local.mjs';

// Existing ordinary local known-ID receipt UI only. Historical synthetic
// records, never a trial application, review action, activation or grant.
const dist=resolve(process.env.TRIAL_STATIC_DIST||'dist'),off=resolve(process.env.TRIAL_STATIC_OFF_DIST||'dist-off');
const origin=process.env.TRIAL_LOCAL_ORIGIN||'http://127.0.0.1:48736';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};
const lookup='/api/studio-trial/requests/';
test('actual own historical rejected receipt is explicit; expired legacy record cannot imply active access or current terms',{timeout:180000},async t=>{
 assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
 assert.doesNotMatch(await readFile(resolve(off,'app/index.html'),'utf8'),/id="trial-receipt-lookup"/);
 assert.match(await readFile(resolve(dist,'app/index.html'),'utf8'),/id="trial-receipt-lookup"/);
 const fixture=await trialStatusFixture(t,{origin});
 const account=await fixture.account('trial-history-fictional');
 const stamp=Date.now()-9*86400000, rejected='fictional-rejected-history',expired='fictional-expired-history';
 await fixture.db.prepare(`INSERT INTO studio_trial_requests
 (id,applicant_id,studio_name,email_verified_at_request,state,auto_promoted,created_at,updated_at,reviewed_at)
 VALUES(?,?,?,1,'rejected',0,?,?,?)`).bind(rejected,account.id,'Fictional rejected proposal',stamp,stamp+2,stamp+2).run();
 await fixture.db.prepare('INSERT INTO studio_trial_policy_snapshots VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(rejected,stamp+1,1,7,1000000000,100,1,1,2,stamp,2,stamp,2,stamp,2,stamp,2,stamp,2,stamp).run();
 // Pre-recorded synthetic expired legacy metadata only; no activation/review
 // function, grant, workspace, provider or real user operation.
 await fixture.db.prepare(`INSERT INTO studio_trial_requests
 (id,applicant_id,studio_name,email_verified_at_request,state,auto_promoted,created_at,updated_at,
 trial_duration_days,trial_storage_limit_mb,trial_seat_limit,trial_started_at,trial_expires_at,reviewed_at)
 VALUES(?,?,?,1,'trial_expired',0,?,?,?,?,?,?,?,?)`)
 .bind(expired,account.id,'Fictional expired historical row',stamp,stamp+7*86400000+1,7,1000,1,stamp+1,stamp+1+7*86400000,stamp+1).run();
 const rows=async()=>({requests:(await fixture.db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results,policies:(await fixture.db.prepare('SELECT * FROM studio_trial_policy_snapshots ORDER BY request_id').all()).results});
 const before=await rows(),reads=[],blocked=[],outside=[],errors=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin);
   if(url.pathname.startsWith('/api/')){
    const permitted=['/api/auth/capabilities','/api/auth/get-session','/api/templates',lookup+rejected,lookup+expired].includes(url.pathname);
    if(req.method!=='GET'||!permitted){outside.push(req.method+' '+url.pathname);res.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"outside_trial_fixture"}');return}
    const headers=new Headers();for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const response=await fixture.mf.dispatchFetch(origin+req.url,{method:req.method,headers,redirect:'manual'});
    if(url.pathname.startsWith(lookup))reads.push([url.pathname,response.status,response.headers.get('cache-control')]);
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    res.writeHead(response.status,output);res.end(Buffer.from(await response.arrayBuffer()));return;
   }
   let path=resolve(dist,'.'+decodeURIComponent(url.pathname));if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(await readFile(path));
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(Number(new URL(origin).port),'127.0.0.1',ok)});
 t.after(()=>new Promise(r=>server.close(r)));
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin&&route.request().resourceType()!=='media'&&!u.pathname.startsWith('/audio/'))return route.continue();blocked.push(u.pathname);return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 const root=page.locator('#trial-receipt-lookup'),receipt=page.locator('#trial-lookup-receipt'),input=page.getByLabel('Request ID'),button=page.getByRole('button',{name:'Check request status'});
 const at=account.cookie.indexOf('=');await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.goto(origin+'/app/',{waitUntil:'load'});await root.waitFor({state:'visible'});
 assert.deepEqual(reads,[]);
 await input.fill(rejected);await input.focus();await page.keyboard.press('Enter');await receipt.waitFor({state:'visible'});
 assert.equal(await page.locator('#trial-receipt-heading').evaluate(e=>document.activeElement===e),true);
 assert.equal(await root.locator('[data-trial-field=id]').textContent(),rejected);
 assert.equal(await root.locator('[data-trial-field=state]').textContent(),'Rejected');
 assert.equal(await root.locator('[data-trial-field=durationDays]').textContent(),'7 days');
 for(const [k,n] of Object.entries({storageBytes:'1000000000',photoLimit:'100',seatLimit:'1',projectLimit:'1'}))
  assert.equal((await root.locator('[data-trial-field='+k+']').textContent()).replace(/\D/g,''),n);
 assert.match(await receipt.textContent(),/Historical proposed limits only, not approved access, available capacity or a production entitlement/);
 const capture=process.env.TRIAL_HISTORY_CAPTURE;
 if(capture){await mkdir(capture,{recursive:true});await receipt.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(capture,'historical-rejected-390.png')});}
 await page.setViewportSize({width:320,height:844});
 assert.ok(await root.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await input.fill(expired);assert.equal(await receipt.isVisible(),false);
 await input.focus();await page.keyboard.press('Enter');
 await page.locator('#trial-lookup-error').waitFor({state:'visible'});
 assert.equal(await receipt.isVisible(),false);assert.equal(await page.locator('#trial-policy-terms').isVisible(),false);
 assert.equal(await page.locator('#trial-policy-unavailable').isVisible(),false);
 assert.match(await page.locator('#trial-lookup-error').textContent(),/Could not check this request/);
 assert.equal(await button.isEnabled(),true);assert.equal(await input.evaluate(e=>e.readOnly),false);
 assert.ok((await root.locator('[data-trial-field]').allTextContents()).every(x=>x===''));
 if(capture){await root.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(capture,'expired-unavailable-320.png')});}
 await input.fill(rejected);await input.focus();await page.keyboard.press('Enter');await receipt.waitFor({state:'visible'});
 assert.equal(await root.locator('[data-trial-field=state]').textContent(),'Rejected');
 assert.deepEqual(reads.map(([path,status])=>[path,status]),[[lookup+rejected,200],[lookup+expired,503],[lookup+rejected,200]]);
 assert.ok(reads.every(([, ,cache])=>cache?.includes('no-store')));
 assert.deepEqual(await rows(),before);assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 // Existing boot shell may attempt unrelated ordinary GETs; denied at the
 // local proxy before invoking Workerd, never a submitted action.
 assert.ok(outside.every(x=>x.startsWith('GET ')),JSON.stringify(outside));
 await context.close();
});
