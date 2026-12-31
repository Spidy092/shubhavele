import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};

for(const focusMode of ['uninterrupted','outside','wheel','page-up','margin'])test('ordinary support submission '+focusMode+' announces pending receipt without repeating a committed request',{timeout:120000},async t=>{
 let fixture, browser, context, release, resolveHeld, rejectHeld, heldStatus=null;
 const hold=new Promise(r=>{release=r});
 const held=new Promise((r,j)=>{resolveHeld=r;rejectHeld=j});
 void held.catch(()=>{});
 const calls=[],unexpected=[],blocked=[],errors=[];
 const root='/api/support/requests';
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const allowed=req.method==='GET'&&(url.pathname==='/api/auth/get-session'||url.pathname===root||/^\/api\/support\/requests\/SV-SUP-[A-F0-9]{8}$/.test(url.pathname))||req.method==='POST'&&url.pathname===root;
    if(!fixture||!allowed){unexpected.push([req.method,url.pathname]);res.writeHead(503);res.end();return}
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    calls.push([req.method,url.pathname]);
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    if(req.method==='POST'){
      if(heldStatus!==null)throw Error('unexpected second submission');
      heldStatus=response.status;
      if(response.status!==201)throw Error('fixture did not commit first request: '+response.status);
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
  }catch(e){if(req.method==='POST')rejectHeld(e);if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  fixture=await supportFixture(t,{origin});
  const account=await fixture.account('support-held-submit');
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
  const status=page.locator('#support-status'), send=page.locator('#support-send'),retry=page.locator('#support-retry'),subject=page.locator('#support-subject'),message=page.locator('#support-message'),category=page.locator('#support-category'),receipt=page.locator('#support-receipt'),code=page.locator('#support-code');
  const idle=(await status.textContent()).trim();
  assert.equal(idle,'Support is available for your verified account.');
  const title='Fictional continuity request',description='A fictional support submission for local testing.';
  const snapshot=async()=>({cases:(await fixture.db.prepare('SELECT * FROM support_intake_requests ORDER BY id').all()).results,events:(await fixture.db.prepare('SELECT * FROM support_intake_events ORDER BY id').all()).results});
  assert.deepEqual(await snapshot(),{cases:[],events:[]});
  await category.selectOption('platform_technical');await subject.fill(title);await message.fill(description);await send.click();
  let deadline;try{await Promise.race([held,new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('fixture did not reach committed first response')),15000)})]);}finally{clearTimeout(deadline)}
  assert.equal(heldStatus,201);
  const committed=await snapshot();assert.equal(committed.cases.length,1);assert.equal(committed.events.length,1);
  const row=committed.cases[0],event=committed.events[0];
  assert.equal(row.subject,title);assert.equal(row.message,description);assert.equal(row.category,'platform_technical');assert.equal(row.state,'submitted');
  assert.equal(event.request_id,row.id);assert.equal(event.action,'submitted');assert.equal(event.next_state,'submitted');
  const countPosts=()=>calls.filter(([method])=>method==='POST').length;
  async function pending(){
   assert.equal(await send.isDisabled(),true);assert.equal(await retry.isDisabled(),true);
   assert.equal(await subject.evaluate(e=>e.readOnly),true);assert.equal(await message.evaluate(e=>e.readOnly),true);assert.equal(await category.isDisabled(),true);
   assert.equal(await subject.inputValue(),title);assert.equal(await message.inputValue(),description);assert.equal(await category.inputValue(),'platform_technical');
   assert.equal(await receipt.isVisible(),false);assert.equal(await page.locator('#support-error').isVisible(),false);
   assert.equal(countPosts(),1);assert.deepEqual(await snapshot(),committed);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
   return {status:(await status.textContent()).trim(),send:(await send.textContent()).trim()};
  }
  const first=await pending();
  // This observation holds the genuine response; no product timeout/SLA is assumed.
  await page.waitForTimeout(1000);
  const second=await pending();
  const outside=page.getByRole('link',{name:'Invitation studio',exact:true});
  if(focusMode==='outside'){await outside.focus();assert.equal(await outside.evaluate(e=>document.activeElement===e),true);}
  else if(focusMode!=='uninterrupted'){
   assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
   const beforeScroll=await page.evaluate(()=>scrollY);
   if(focusMode==='wheel'){await page.mouse.move(5,400);await page.mouse.wheel(0,-650);}
   else if(focusMode==='page-up')await page.keyboard.press('PageUp');
   else await page.mouse.click(1,425);
   if(focusMode!=='margin')await page.waitForFunction(y=>scrollY<y-5,beforeScroll);
   assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
  }
  release();
  await receipt.waitFor({state:'visible'});
  if(focusMode==='outside')assert.equal(await outside.evaluate(e=>document.activeElement===e),true,'A deliberate outside focus move during a held native submit must be preserved');
  else if(focusMode!=='uninterrupted')assert.equal(await page.evaluate(()=>document.activeElement===document.body),true,'Deliberate navigation during held native submit must not force receipt focus');
  else assert.equal(await page.locator('#support-receipt-heading').evaluate(e=>document.activeElement===e),true,'An uninterrupted explicit submission must focus the case receipt');
  t.diagnostic('Confirmed focus '+JSON.stringify(await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id}))));
  const number=(await page.locator('#support-receipt-code').textContent()).trim();
  assert.match(number,/^SV-SUP-[A-F0-9]{8}$/);assert.equal(number,row.acknowledgement_code);
  assert.equal((await page.locator('#support-receipt-state').textContent()).trim(),'Submitted');
  assert.equal((await page.locator('#support-receipt-subject').textContent()).trim(),title);
  assert.equal((await status.textContent()).trim(),'Support request recorded. Keep your private case number.');
  assert.equal(await send.isDisabled(),false);assert.equal(await retry.isVisible(),false);
  await page.reload({waitUntil:'load'});await page.locator('#support-private').waitFor({state:'visible'});
  await code.fill(number);await page.locator('#support-find').click();await receipt.waitFor({state:'visible'});
  assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),number);
  assert.equal(await page.locator('#support-history-list li').count(),1);
  assert.match(await page.locator('#support-history-list li').textContent(),/^Submitted · /);
  assert.equal(countPosts(),1);assert.equal(calls.filter(([method,path])=>method==='GET'&&path===root+'/'+number).length,1);
  assert.deepEqual(await snapshot(),committed);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  // Assert the pending feedback only after the complete existing receipt/readback control.
  t.diagnostic('Pending UI while one genuine receipt was held: '+JSON.stringify({first,second}));
  const announcesPending=({status})=>status!==idle&&/\b(?:sending|submitting|recording|confirming|waiting|in progress|pending|checking)\b/i.test(status)&&!/\b(?:recorded|submitted|confirmed|success(?:ful|fully)?)\b/i.test(status);
  assert.ok(announcesPending(first)&&announcesPending(second),'Ordinary pending submission must announce progress rather than leave the prior idle account status');
 }finally{
  release();await context?.close();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));
 }
});
