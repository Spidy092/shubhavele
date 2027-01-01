import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};

for(const focusMode of ['uninterrupted','wheel','page-up','margin'])test('ordinary existing support lookup '+focusMode+' preserves intentional navigation',{timeout:120000},async t=>{
 let fixture, browser, context, release, resolveHeld, rejectHeld, heldStatus=null;
 const hold=new Promise(r=>{release=r});
 const held=new Promise((r,j)=>{resolveHeld=r;rejectHeld=j});
 void held.catch(()=>{});
 const calls=[],unexpected=[],blocked=[],errors=[];
 const root='/api/support/requests',caseNumber='SV-SUP-ABCDEF12',lookupPath=root+'/'+caseNumber;
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const allowed=req.method==='GET'&&['/api/auth/get-session',root,lookupPath].includes(url.pathname);
    if(!fixture||!allowed){unexpected.push([req.method,url.pathname]);res.writeHead(503);res.end();return}
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    calls.push([req.method,url.pathname]);
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    if(url.pathname===lookupPath){
      if(heldStatus!==null)throw Error('unexpected second lookup');
      heldStatus=response.status;
      if(response.status!==200)throw Error('fixture did not read the existing case: '+response.status);
      resolveHeld();
      await hold; // Actual successful response, delayed before browser headers.
    }
    if(res.destroyed)return;
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    const cookies=response.headers.getSetCookie();if(cookies.length)output['set-cookie']=cookies;
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   const name=decodeURIComponent(url.pathname);let path=resolve(dist,'.'+name);
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   const bytes=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(bytes);
  }catch(e){if(req.url===lookupPath)rejectHeld(e);if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  fixture=await supportFixture(t,{origin});
  const account=await fixture.account('support-held-lookup');
  const stamp=Date.now()-1000,caseId='fictional-history-case',title='Fictional continuity';
  // Existing inert case in disposable fixture, not a submission or real data.
  await fixture.db.prepare(`INSERT INTO support_intake_requests
   (id,requester_id,client_request_id,category,routing_queue,subject,message,state,acknowledgement_code,created_at,updated_at)
   VALUES(?,?,?,'platform_technical','platform_engineering',?,'Fictional support case','submitted',?,?,?)`).bind(caseId,account.id,'fixture-history-intent',title,caseNumber,stamp,stamp).run();
  await fixture.db.prepare(`INSERT INTO support_intake_events(id,request_id,actor_id,action,next_state,recorded_at)
   VALUES(?,?,?,'submitted','submitted',?)`).bind('fictional-history-event',caseId,account.id,stamp).run();
  assert.ok(process.env.LOCAL_CHROMIUM,'set LOCAL_CHROMIUM to the authorized local Chromium executable');
  browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin){if(['image','media'].includes(route.request().resourceType()))return route.abort();return route.continue();}blocked.push(u.origin);return route.abort()});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  const at=account.cookie.indexOf('=');
  await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
  await page.goto(origin+'/app/support/',{waitUntil:'load'});
  await page.locator('#support-private').waitFor({state:'visible'});
  const status=page.locator('#support-status'),find=page.locator('#support-find'),receipt=page.locator('#support-receipt'),code=page.locator('#support-code');
  const snapshot=async()=>({cases:(await fixture.db.prepare('SELECT * FROM support_intake_requests ORDER BY id').all()).results,events:(await fixture.db.prepare('SELECT * FROM support_intake_events ORDER BY id').all()).results});
  const before=await snapshot();assert.equal(before.cases.length,1);assert.equal(before.events.length,1);
  assert.equal((await status.textContent()).trim(),'Support is available for your verified account.');
  await code.fill(caseNumber);await find.click();
  let deadline;try{await Promise.race([held,new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('fixture did not reach genuine held lookup response')),15000)})]);}finally{clearTimeout(deadline)}
  assert.equal(heldStatus,200);assert.equal(await find.isDisabled(),true);
  assert.equal(await code.evaluate(e=>e.readOnly),true);assert.equal(await receipt.isVisible(),false);
  assert.equal((await status.textContent()).trim(),'Checking case status…');
  await page.waitForFunction(()=>document.activeElement===document.body,undefined,{timeout:2000});
  assert.equal(await page.evaluate(()=>document.activeElement===document.body),true,'Disabled lookup button should leave BODY active during the genuine pending read');
  if(focusMode!=='uninterrupted'){
    const beforeScroll=await page.evaluate(()=>scrollY);
    if(focusMode==='wheel'){assert.ok(beforeScroll>5,'Native scroll starts below the top');await page.mouse.move(5,400);await page.mouse.wheel(0,-650);}
    else if(focusMode==='page-up'){assert.ok(beforeScroll>5,'Native scroll starts below the top');await page.keyboard.press('PageUp');}
    else await page.mouse.click(1,425);
    if(focusMode!=='margin')await page.waitForFunction(y=>scrollY<y-5,beforeScroll,{timeout:2000});
    assert.equal(await page.evaluate(()=>document.activeElement===document.body),true,'Deliberate navigation does not change active BODY before response');
  }
  release();await receipt.waitFor({state:'visible'});
  await page.waitForFunction(()=>!document.querySelector('#support-find').disabled);
  assert.equal((await status.textContent()).trim(),'Case status updated.');
  assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),caseNumber);
  assert.equal((await page.locator('#support-receipt-state').textContent()).trim(),'Submitted');
  assert.equal((await page.locator('#support-receipt-subject').textContent()).trim(),title);
  assert.equal(await page.locator('#support-history-list li').count(),1);
  assert.match(await page.locator('#support-history-list li').textContent(),/^Submitted · /);
  assert.equal(await code.evaluate(e=>e.readOnly),false);
  assert.equal(calls.filter(([method,path])=>method==='GET'&&path===lookupPath).length,1);
  assert.deepEqual(await snapshot(),before);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  const actualFocus=await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id}));
  t.diagnostic('Genuine historical lookup settled: '+JSON.stringify({focusMode,actualFocus,reads:1}));
  if(focusMode==='uninterrupted')assert.equal(await page.locator('#support-receipt-heading').evaluate(e=>document.activeElement===e),true,'Uninterrupted deliberate lookup still focuses the receipt');
  else assert.equal(actualFocus.tag,'BODY','Deliberate navigation during held native lookup must not force receipt focus');
 }finally{
  release();await context?.close();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));
 }
});
