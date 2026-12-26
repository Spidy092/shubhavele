import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};

test('actual local in-app support shell submits, recovers same receipt and looks up status', {timeout:180000},async t=>{
 let fixture,drop=true;
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    if(!fixture){res.writeHead(503);res.end();return}
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    // Only a disposable ambiguous response, after the actual app accepted
    // the exact first request. The browser must explicitly retry the same key.
    if(drop&&url.pathname==='/api/support/requests'&&req.method==='POST'&&response.status===201){drop=false;res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'fixture_receipt_not_confirmed'}));return}
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    const cookies=response.headers.getSetCookie();if(cookies.length)output['set-cookie']=cookies;
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   const name=decodeURIComponent(url.pathname);let path=resolve(dist,'.'+name);
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   const bytes=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(bytes);
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const origin='http://127.0.0.1:'+server.address().port;
 fixture=await supportFixture(t,{origin});
 const a=await fixture.account('support-browser');
 assert.ok(process.env.LOCAL_CHROMIUM,'set LOCAL_CHROMIUM to the authorized local Chromium executable');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const blocked=[];
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();blocked.push(u.origin);return route.abort()});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/support/',{waitUntil:'load'});
 await page.locator('#support-unavailable').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-private').isVisible(),false);
 const at=a.cookie.indexOf('=');
 await context.addCookies([{name:a.cookie.slice(0,at),value:a.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.reload({waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-category option[value="studio_assistance"]').isDisabled(),true);
 const continuity=(await page.locator('#support-continuity').textContent())||'';
 assert.match(continuity,/hosting continues through its purchased term/);assert.match(continuity,/platform technical support/);assert.match(continuity,/not passwords/);assert.match(continuity,/does not automatically transfer custody or incur a new charge/);
 await page.locator('#support-category').selectOption('platform_technical');
 await page.locator('#support-subject').fill('Fictional paid-site question');
 await page.locator('#support-message').fill('A fictional support request for continuity.');
 await page.locator('#support-send').click();
 await page.locator('#support-retry').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-subject').getAttribute('readonly'),'');
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 await page.locator('#support-retry').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 const code=(await page.locator('#support-receipt-code').textContent()).trim();
 assert.match(code,/^SV-SUP-[A-F0-9]{8}$/);
 assert.equal((await page.locator('#support-receipt-state').textContent()).trim(),'Submitted');
 assert.match(await page.locator('#support-receipt-notice').textContent(),/does not authorize charges or guarantee a deadline/);
 assert.equal(await page.locator('#support-history-list').isVisible(),false);
 assert.match(await page.locator('#support-history-note').textContent(),/Check or refresh this case/);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_events').first()).n,1);
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await page.reload({waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-receipt').isVisible(),false);
 await page.locator('#support-code').fill(code);
 await page.locator('#support-find').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),code);
 assert.equal((await page.locator('#support-receipt-state').textContent()).trim(),'Submitted');
 assert.equal(await page.locator('#support-history-list').isVisible(),true);
 assert.equal(await page.locator('#support-history-list li').count(),1);
 assert.match(await page.locator('#support-history-list li').textContent(),/^Submitted · /);
 assert.match(await page.locator('#support-history-note').textContent(),/do not establish a transfer or resolve the underlying problem/);
 // The actual recorded history remains readable at every existing width;
 // this checks the same rendered receipt, with no further case request.
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.equal(await page.locator('#support-history-list').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.ok(await page.locator('#support-history-list li').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1}));
 }
 // A displayed case is tied to the normalized lookup value. Editing to
 // another value must not leave the previous receipt or its Refresh action
 // visible, and an ordinary in-flight read must not overwrite an edit.
 await page.locator('#support-code').fill(code.toLowerCase());
 assert.equal(await page.locator('#support-receipt').isVisible(),true);
 await page.locator('#support-code').fill('SV-SUP-');
 assert.equal(await page.locator('#support-receipt').isVisible(),false);
 assert.equal(await page.locator('#support-refresh').isVisible(),false);
 assert.equal(await page.locator('#support-history-list li').count(),0);
 assert.equal(await page.locator('#support-code').inputValue(),'SV-SUP-');
 await page.locator('#support-code').fill(code);
 let resume;const hold=new Promise(resolve=>{resume=resolve});
 const existingCase=origin+'/api/support/requests/'+code;
 await page.route(existingCase,async route=>{await hold;await route.continue()});
 try{
  const requested=page.waitForRequest(existingCase);
  await page.locator('#support-find').click();await requested;
  assert.equal(await page.locator('#support-code').evaluate(e=>e.readOnly),true);
 }finally{resume();}
 await page.locator('#support-receipt').waitFor({state:'visible'});
 assert.equal(await page.locator('#support-code').evaluate(e=>e.readOnly),false);
 assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),code);
 assert.equal(await page.locator('#support-history-list li').count(),1);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 assert.equal((await fixture.db.prepare('SELECT COUNT(*) n FROM support_intake_events').first()).n,1);
 assert.deepEqual(blocked,[]);
 await context.close();
 const staticContext=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:800}});
 await staticContext.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();blocked.push(u.origin);return route.abort()});
 const staticPage=await staticContext.newPage();await staticPage.goto(origin+'/app/support/',{waitUntil:'load'});
 assert.match(await staticPage.locator('noscript').textContent(),/JavaScript and a verified account/);
 assert.equal((await staticPage.locator('#support-status').textContent()).trim(),'Use a verified account and JavaScript to request support.');
 assert.equal(await staticPage.locator('#support-private').isVisible(),false);
 await staticContext.close();assert.deepEqual(blocked,[]);
});
