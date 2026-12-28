// Actual local existing known-ID receipt path, all data fictional and disposable.
// Hold ordinary read headers/body only; do not invoke other authority or mutation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {trialStatusFixture} from './fixtures/studio-trial-status-local.mjs';
const dist=resolve(process.env.TRIAL_STATIC_DIST||'dist'),off=resolve(process.env.TRIAL_STATIC_OFF_DIST||'dist-off');
const origin=process.env.TRIAL_LOCAL_ORIGIN||'http://127.0.0.1:48728';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};
const lookup='/api/studio-trial/requests/';

test('actual local receipt headers/body time out safely; explicit retry only, uncertain session conceals', {timeout:180000},async t=>{
 assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
 assert.doesNotMatch(await readFile(resolve(off,'app/index.html'),'utf8'),/id="trial-receipt-lookup"/);
 assert.match(await readFile(resolve(dist,'app/index.html'),'utf8'),/id="trial-receipt-lookup"/);
 const fixture=await trialStatusFixture(t,{origin}),a=await fixture.account('trial-timeout-a');
 const stamp=Date.now()-2000,id='fictional-timeout-receipt',url=origin+lookup+id;
 await fixture.db.prepare(`INSERT INTO studio_trial_requests
 (id,applicant_id,studio_name,email_verified_at_request,state,auto_promoted,created_at,updated_at)
 VALUES(?,?,?,1,'pending_review',0,?,?)`).bind(id,a.id,'Fictional Studio',stamp,stamp+2).run();
 const snapshot=async()=>({requests:(await fixture.db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results,policy:(await fixture.db.prepare('SELECT * FROM studio_trial_policy_snapshots ORDER BY request_id').all()).results});
 const before=await snapshot(),reads=[],unrelated=[],blocked=[],errors=[];
 let nextHold=null;
 const activeHolds=new Set();
 const holdRead=(path,kind)=>{assert.equal(nextHold,null);let entered,release;
  const at=new Promise(r=>entered=r),wait=new Promise(r=>release=r);
  const state={path,kind,entered,wait,release};nextHold=state;activeHolds.add(state);
  return {at,release:()=>{release();activeHolds.delete(state)}};
 };
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(u.pathname.startsWith('/api/')){
    const permitted=['/api/auth/capabilities','/api/auth/get-session','/api/templates',lookup+id].includes(u.pathname);
    if(req.method!=='GET'||!permitted){unrelated.push(req.method+' '+u.pathname);res.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"error":"outside_trial_fixture"}');return}
    if(u.pathname===lookup+id)reads.push(u.pathname);
    const held=nextHold?.path===u.pathname?nextHold:null;if(held)nextHold=null;
    const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
    const response=await fixture.mf.dispatchFetch(origin+req.url,{method:req.method,headers,redirect:'manual'});
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    const bytes=Buffer.from(await response.arrayBuffer());
    if(held?.kind==='headers'){held.entered();await held.wait;if(res.destroyed)return;}
    res.writeHead(response.status,output);
    if(held?.kind==='body'){res.write(bytes.subarray(0,1));held.entered();await held.wait;if(res.destroyed)return;res.end(bytes.subarray(1));return}
    res.end(bytes);return;
   }
   let path=resolve(dist,'.'+decodeURIComponent(u.pathname));if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(await readFile(path));
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(Number(new URL(origin).port),'127.0.0.1',ok)});
 t.after(async()=>{for(const h of activeHolds)h.release();server.closeAllConnections();await new Promise(r=>server.close(r))});
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});t.after(()=>context.close());
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();blocked.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(16000);
 const root=page.locator('#trial-receipt-lookup'),receipt=page.locator('#trial-lookup-receipt'),input=page.getByLabel('Request ID'),button=page.getByRole('button',{name:'Check request status'}),error=page.locator('#trial-lookup-error');
 const at=a.cookie.indexOf('=');await context.addCookies([{name:a.cookie.slice(0,at),value:a.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.goto(origin+'/app/',{waitUntil:'load'});await expect(root).toBeVisible();assert.deepEqual(reads,[]);
 const verifyReceipt=async()=>{await expect(receipt).toBeVisible();await expect(root.locator('[data-trial-field=id]')).toHaveText(id);await expect(root.locator('[data-trial-field=state]')).toHaveText('Pending review');await expect(page.locator('#trial-policy-unavailable')).toBeVisible();await expect(page.locator('#trial-policy-terms')).toBeHidden();};
 await input.fill(id);await button.click();await verifyReceipt();assert.equal(reads.length,1);
 for(const kind of ['headers','body']){
  const h=holdRead(lookup+id,kind),count=reads.length;
  await button.click();await h.at;
  await expect(receipt).toBeHidden();await expect(button).toBeDisabled();await expect(input).toHaveAttribute('readonly','');
  try{
   // Baseline never exits disabled state while this actual local response is held.
   await expect(error).toHaveText('Request check timed out. Check request status again.',{timeout:14000});
   await expect(button).toBeEnabled();await expect(input).not.toHaveAttribute('readonly','');await expect(input).toHaveValue(id);await expect(receipt).toBeHidden();
   assert.equal(reads.length,count+1,'no automatic retry');
  }finally{h.release()}
  await expect(error).toBeVisible();await expect(receipt).toBeHidden();
  await button.click();await verifyReceipt();assert.equal(reads.length,count+2,'one explicit retry');
 }
 // A session read is itself uncertain: never display a receipt or retain its
 // ID when the pending fresh identity check cannot complete.
 const h=holdRead('/api/auth/get-session','headers'),count=reads.length;
 await button.click();await h.at;
 try{await expect(root).toBeHidden({timeout:14000});await expect(input).toHaveValue('');assert.equal(reads.length,count,'no receipt read under uncertain session');}
 finally{h.release()}
 await expect(receipt).toBeHidden();
 await page.reload({waitUntil:'load'});await expect(root).toBeVisible();await expect(input).toHaveValue('');
 await input.fill(id);await button.click();await verifyReceipt();assert.equal(reads.length,count+1);
 // Loss of the verified actor while a read stalls must conceal, not retain.
 const lost=holdRead(lookup+id,'headers'),prior=reads.length;
 await button.click();await lost.at;await context.clearCookies();
 try{await expect(root).toBeHidden({timeout:14000});await expect(receipt).toBeHidden();await expect(input).toHaveValue('');assert.equal(reads.length,prior+1);}
 finally{lost.release()}
 assert.deepEqual(await snapshot(),before);assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);assert.ok(unrelated.every(x=>x.startsWith('GET ')),JSON.stringify(unrelated));
});
