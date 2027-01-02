import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

// Actual compiled ordinary local support page and existing native fictional
// support submission. No external requests, clipboard, real user or operator.
const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png'};
test('actual native private support receipt and unsent fields are masked and scope-checked on visible focus',{timeout:120000},async t=>{
 let fixture,browser,context,exactLookupPath=null,allowSetupPost=true;
 const apiCalls=[],unexpected=[],pageErrors=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const permitted=(req.method==='GET'&&(url.pathname==='/api/auth/get-session'||url.pathname==='/api/support/requests'||(exactLookupPath!==null&&url.pathname===exactLookupPath)))||(allowSetupPost&&req.method==='POST'&&url.pathname==='/api/support/requests');
    if(!permitted||!fixture){unexpected.push(req.method+' '+url.pathname);res.writeHead(404);res.end();return;}
    if(req.method==='POST')allowSetupPost=false;
    const observed={method:req.method,path:url.pathname,owner:null,status:null};apiCalls.push(observed);
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer()),output=Object.fromEntries(response.headers);
    observed.status=response.status;if(url.pathname==='/api/auth/get-session')try{observed.owner=JSON.parse(bytes).user?.id??null;}catch{}
    delete output['content-length'];delete output['content-encoding'];
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   let path=resolve(dist,'.'+decodeURIComponent(url.pathname));
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(await readFile(path));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{
  try{await context?.close();await browser?.close();}finally{
   server.closeAllConnections?.();await new Promise(r=>server.close(r));
  }
 });
 const origin='http://127.0.0.1:'+server.address().port;
 fixture=await supportFixture(t,{origin});
 const account=await fixture.account('focus-support-owner'),other=await fixture.account('focus-support-other');
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){unexpected.push(u.origin);return r.abort();}return r.continue();});
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>pageErrors.push(e.message));
 const installCookie=async who=>{const at=who.cookie.indexOf('=');await context.addCookies([{name:who.cookie.slice(0,at),value:who.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);};
 await installCookie(account);
 await page.goto(origin+'/app/support/',{waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 const subject='Fictional private support subject for the first owner';
 await page.locator('#support-category').selectOption('platform_technical');
 await page.locator('#support-subject').fill(subject);
 await page.locator('#support-message').fill('Fictional fixture for checking the complete private support subject.');
 assert.equal(await page.locator('#support-subject').inputValue(),subject);
 await page.locator('#support-send').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 const field=page.locator('#support-receipt-subject');
 assert.equal(await field.textContent(),subject);
 assert.match((await page.locator('#support-receipt-code').textContent()).trim(),/^SV-SUP-[A-F0-9]{8}$/);
 // Exact native case history before any account transition; no browser or
 // system clipboard, real data, role, provider, or second support request.
 const code=(await page.locator('#support-receipt-code').textContent()).trim();
 exactLookupPath='/api/support/requests/'+encodeURIComponent(code);
 await page.locator('#support-find').click();
 await page.locator('#support-history-list').waitFor({state:'visible'});
 const history=await page.locator('#support-history-list').textContent();assert.ok(history.includes('Submitted'));
 assert.equal(await field.textContent(),subject);
 const controls=page.locator('#support-private'),copy=page.locator('#support-copy-number');
 assert.equal(await controls.isVisible(),true);assert.equal(await copy.isEnabled(),true);
 // Same-owner control: an unsubmitted draft is local user input; a native
 // focus recheck should mask private contents then retain them only for the
 // same verified account. Do not send this new form.
 await page.locator('#support-subject').fill('Fictional unsent subject');
 await page.locator('#support-message').fill('Fictional unsent support text, never submitted.');
 const focus=async()=>{
  const start=apiCalls.length;
  const immediate=await page.evaluate(()=>{
   const before=document.visibilityState;
   window.dispatchEvent(new Event('focus'));
   return {before,after:document.visibilityState,hidden:document.getElementById('support-private').hidden};
  });
  // Standard lifecycle event is dispatched in actual browser; it is not a
  // claim of physical OS window focus. Native cookie/identity are real local.
  // Wait for any actual session + metadata recheck, without injecting requests.
  const deadline=Date.now()+3500;
  while(Date.now()<deadline&&!apiCalls.slice(start).some(c=>c.method==='GET'&&c.path==='/api/support/requests'))await new Promise(r=>setTimeout(r,25));
  if(apiCalls.slice(start).some(c=>c.method==='GET'&&c.path==='/api/support/requests')){
   await controls.waitFor({state:'visible',timeout:10000});
  }
  return {immediate,calls:apiCalls.slice(start).map(c=>({method:c.method,path:c.path==='/api/auth/get-session'?'session':c.path==='/api/support/requests'?'metadata':'other',owner:c.owner===account.id?'first':c.owner===other.id?'second':null,status:c.status}))};
 };
 const same=await focus();
 const sameView={subject:await field.textContent(),history:await page.locator('#support-history-list').textContent(),
  unsent:await page.locator('#support-subject').inputValue(),message:await page.locator('#support-message').inputValue(),copyEnabled:await copy.isEnabled()};
 // Actual browser session replacement with independently native verified
 // fictional account B. Keep the support document visible; do not navigate.
 const second=await fixture.json(await fixture.call('/api/auth/get-session?disableCookieCache=true',{cookie:other.cookie}),200);
 assert.equal(second.user.id,other.id);assert.equal(second.user.emailVerified,true);
 assert.equal(await page.evaluate(()=>document.visibilityState),'visible');
 await context.clearCookies();await installCookie(other);
 const cookieAt=other.cookie.indexOf('=');const nativeCookies=await context.cookies(origin);
 assert.ok(nativeCookies.some(c=>c.name===other.cookie.slice(0,cookieAt)&&c.value===other.cookie.slice(cookieAt+1)),'actual browser context now carries the second native session cookie');
 assert.ok(!nativeCookies.some(c=>c.name===account.cookie.split('=')[0]&&c.value===account.cookie.slice(account.cookie.indexOf('=')+1)),'first native cookie replaced');
 const changed=await focus();
 const changedView={receiptHidden:!(await page.locator('#support-receipt').isVisible()),subject:await field.textContent(),
  history:await page.locator('#support-history-list').textContent(),unsent:await page.locator('#support-subject').inputValue(),
  message:await page.locator('#support-message').inputValue(),copyEnabled:await copy.isEnabled(),lookup:await page.locator('#support-code').inputValue()};
 const rows=(await fixture.db.prepare('SELECT requester_id,subject FROM support_intake_requests').all()).results;
 assert.deepEqual(rows,[{requester_id:account.id,subject}]);
 assert.equal((await fixture.db.prepare('SELECT count(*) n FROM support_intake_events').first()).n,1);
 assert.deepEqual(apiCalls.filter(c=>c.method!=='GET').map(c=>[c.method,c.path]),[['POST','/api/support/requests']]);
 assert.equal(apiCalls.filter(c=>c.method==='GET'&&c.path===exactLookupPath).length,1);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('SUPPORT_VISIBLE_FOCUS_SCOPE '+JSON.stringify({same:same.immediate,sameCalls:same.calls,
  sameRetained:sameView.subject===subject&&sameView.history===history&&sameView.unsent==='Fictional unsent subject'&&sameView.message==='Fictional unsent support text, never submitted.',
  changed:changed.immediate,changedCalls:changed.calls,changedCleared:{receiptHidden:changedView.receiptHidden,subjectEmpty:changedView.subject==='',historyEmpty:changedView.history==='',unsentEmpty:changedView.unsent==='',messageEmpty:changedView.message==='',lookupEmpty:changedView.lookup==='',copyEnabled:changedView.copyEnabled}}));
 assert.equal(same.immediate.before,'visible');assert.equal(same.immediate.after,'visible');
 assert.equal(changed.immediate.before,'visible');assert.equal(changed.immediate.after,'visible');
 assert.equal(changed.immediate.hidden,true,'returning focus must immediately mask the old private receipt before checking account');
 assert.ok(changed.calls.some(c=>c.path==='session'&&c.owner==='second'&&c.status===200),'actual current verified account B was checked');
 assert.ok(changed.calls.some(c=>c.path==='metadata'&&c.status===200),'actual current account support metadata reverified');
 assert.deepEqual(changedView,{receiptHidden:true,subject:'',history:'',unsent:'',message:'',copyEnabled:false,lookup:''});
 assert.equal(same.immediate.hidden,true,'same-owner focus also masks until current account checked');
 assert.ok(same.calls.some(c=>c.path==='session'&&c.owner==='first'&&c.status===200));
 assert.ok(same.calls.some(c=>c.path==='metadata'&&c.status===200));
 assert.deepEqual(sameView,{subject,history,unsent:'Fictional unsent subject',message:'Fictional unsent support text, never submitted.',copyEnabled:true});
});
