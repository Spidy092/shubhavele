import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

// Existing local-only ordinary support gate, one fictional verified requester
// and one known nonexistent reference in a disposable empty support database.
// Actual GET404, no support POST, new route, account/authority change or timeout.
const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
test('Native ordinary missing support case returns keyboard focus to the retained lookup field',{timeout:90000},async t=>{
 assert.ok((await stat(resolve(dist,'app/support/index.html'))).isFile(),'actual enabled local support build');
 const code='SV-SUP-ABCDEF12',path='/api/support/requests/'+code;
 let fixture;
 const reads=[],sessions=[],unexpected=[],outside=[],errors=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    if(!fixture||req.method!=='GET'||url.search||!['/api/auth/get-session','/api/support/requests',path].includes(url.pathname)){
     unexpected.push(req.method+' '+url.pathname);res.writeHead(404,{'Content-Type':'application/json'});res.end('{"error":"outside_fixture"}');return;
    }
    if(url.pathname==='/api/auth/get-session')sessions.push(url.pathname);
    const headers=new Headers();for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual'});
    if(url.pathname===path)reads.push({path,status:response.status});
    const bytes=Buffer.from(await response.arrayBuffer()),output=Object.fromEntries(response.headers);
    delete output['content-length'];delete output['content-encoding'];res.writeHead(response.status,output);res.end(bytes);return;
   }
   if(req.method!=='GET'||!['/app/support/','/app/studio.css'].includes(url.pathname)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(url.pathname)){
    unexpected.push(req.method+' static '+url.pathname);res.writeHead(404);res.end();return;
   }
   let file=resolve(dist,'.'+decodeURIComponent(url.pathname));if(!file.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   const type=mime[extname(file)];assert.ok(type);res.writeHead(200,{'Content-Type':type});res.end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
 const origin='http://127.0.0.1:'+server.address().port;
 fixture=await supportFixture(t,{origin});
 const account=await fixture.account('fictional-support-focus');
 const session=await fixture.json(await fixture.call('/api/auth/get-session',{cookie:account.cookie}),200);
 assert.equal(session.user.id,account.id);assert.equal(session.user.emailVerified,true);
 const snapshot=async()=>({cases:(await fixture.db.prepare('SELECT * FROM support_intake_requests ORDER BY id').all()).results,events:(await fixture.db.prepare('SELECT * FROM support_intake_events ORDER BY id').all()).results});
 const before=await snapshot();assert.deepEqual(before,{cases:[],events:[]});
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
  try{
   await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!==origin){outside.push(url.origin);return route.abort();}
    if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
    if(req.method()!=='GET'){unexpected.push(req.method()+' '+p);return route.abort();}
    return route.continue();
   });
   const at=account.cookie.indexOf('=');await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   const input=page.locator('#support-code'),find=page.locator('#support-find'),receipt=page.locator('#support-receipt'),history=page.locator('#support-history-list'),error=page.locator('#support-error'),privatePage=page.locator('#support-private');
   await page.goto(origin+'/app/support/',{waitUntil:'load'});await expect(privatePage).toBeVisible();
   assert.equal(reads.length,0);await expect(receipt).toBeHidden();
   await input.fill(code);await expect(input).toHaveValue(code);
   await input.focus();await page.keyboard.press('Tab');await expect(find).toBeFocused();
   const baselineSessions=sessions.length;
   const actual=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='GET');
   await page.keyboard.press('Enter');assert.equal((await actual).status(),404);
   await expect(error).toHaveText('Case not found for this account.');await expect(find).toBeEnabled();await expect(input).not.toHaveAttribute('readonly','');
   await expect(privatePage).toBeVisible();await expect(input).toHaveValue(code);await expect(receipt).toBeHidden();await expect(history.locator('li')).toHaveCount(0);
   assert.deepEqual(reads,[{path,status:404}]);assert.ok(sessions.length>=baselineSessions+2,'current verified requester checked before and after failure');
   assert.deepEqual(await snapshot(),before);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
   const observed=await page.evaluate(()=>({activeTag:document.activeElement?.tagName,activeId:document.activeElement?.id}));
   t.diagnostic(JSON.stringify({observed,lookupRetained:await input.inputValue()===code,findEnabled:await find.isEnabled(),nativeReads:reads,sessionReads:sessions.length-baselineSessions,cases:0,events:0}));
   // Exact actual keyboard error recovery oracle; no synthetic focus or retry.
   await expect(input).toBeFocused();
  }finally{await context.close();}
 }finally{await browser.close();}
});
