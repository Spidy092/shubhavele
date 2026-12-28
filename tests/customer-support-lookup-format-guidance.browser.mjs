import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

// Existing local-only ordinary support shell; fictional empty support fixture.
// Incomplete nonempty number must be rejected locally with no case GET or write.
const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff'};
test('Native ordinary incomplete support case number receives input-associated correction without a lookup',{timeout:90000},async t=>{
 assert.ok((await stat(resolve(dist,'app/support/index.html'))).isFile(),'actual enabled local support build');
 const code='SV-SUP-',corrected='SV-SUP-ABCDEF12';
 let fixture;
 const reads=[],sessions=[],metadata=[],unexpected=[],outside=[],errors=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    if(!fixture||req.method!=='GET'||url.search||!['/api/auth/get-session','/api/support/requests'].includes(url.pathname)){
     unexpected.push(req.method+' '+url.pathname);res.writeHead(404,{'Content-Type':'application/json'});res.end('{"error":"outside_fixture"}');return;
    }
    if(url.pathname==='/api/auth/get-session')sessions.push(url.pathname);
    if(url.pathname==='/api/support/requests')metadata.push(url.pathname);
    const headers=new Headers();for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual'});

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
 const account=await fixture.account('fictional-support-format');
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
    if(req.method()!=='GET'||(p.startsWith('/api/')&&!['/api/auth/get-session','/api/support/requests'].includes(p))){unexpected.push(req.method()+' '+p);return route.abort();}
    if(p.startsWith('/api/'))reads.push(p);
    return route.continue();
   });
   const at=account.cookie.indexOf('=');await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   const input=page.locator('#support-code'),find=page.locator('#support-find'),receipt=page.locator('#support-receipt'),history=page.locator('#support-history-list'),error=page.locator('#support-error'),privatePage=page.locator('#support-private');
   await page.goto(origin+'/app/support/',{waitUntil:'load'});await expect(privatePage).toBeVisible();
   await expect(receipt).toBeHidden();
   assert.equal(metadata.length,1);assert.equal(sessions.length,2);
   const baselineReads=[...reads],baselineSessions=sessions.length,baselineMetadata=metadata.length;
   const observe=()=>input.evaluate(el=>{
    const ids=(el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
    return {focused:document.activeElement===el,activeId:document.activeElement?.id||null,invalid:el.getAttribute('aria-invalid'),associated:ids.map(id=>document.getElementById(id)).filter(Boolean).map(node=>({visible:node.getClientRects().length>0,text:node.textContent||''}))};
   });
   await input.fill(code);await expect(input).toHaveValue(code);
   await input.focus();await page.keyboard.press('Tab');await expect(find).toBeFocused();
   await page.keyboard.press('Enter');
   await expect(error).toBeVisible();await expect(error).toHaveText('Enter the complete case number.');
   await expect(find).toBeEnabled();await expect(input).not.toHaveAttribute('readonly','');
   await expect(privatePage).toBeVisible();await expect(input).toHaveValue(code);await expect(receipt).toBeHidden();await expect(history.locator('li')).toHaveCount(0);
   const invalid=await observe();t.diagnostic('INCOMPLETE_CASE_GUIDANCE '+JSON.stringify({invalid,retained:await input.inputValue(),globalError:await error.textContent(),readDelta:reads.slice(baselineReads.length)}));
   // Edit to a syntactically valid fictional shape only. Never activate Find
   // again or request a case, demonstrate local correction presentation.
   await input.fill(corrected.toLowerCase());await expect(input).toHaveValue(corrected.toLowerCase());
   await expect(find).toBeEnabled();await expect(receipt).toBeHidden();await expect(history.locator('li')).toHaveCount(0);
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const recovered=await observe();t.diagnostic('EDITED_CASE_GUIDANCE '+JSON.stringify({recovered,retained:await input.inputValue(),globalErrorVisible:await error.isVisible(),globalError:await error.textContent(),readDelta:reads.slice(baselineReads.length),cases:0,events:0}));
   assert.deepEqual(reads,baselineReads);assert.equal(sessions.length,baselineSessions);assert.equal(metadata.length,baselineMetadata);
   assert.deepEqual(await snapshot(),before);assert.deepEqual(unexpected,[]);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
   // Both actual stages preserved before any new semantic expectation.
   assert.notEqual(recovered.invalid,'true','Valid-shaped edit clears its own invalid marker');
   assert.equal(recovered.associated.some(n=>n.visible&&/enter.*complete|case number.*required/i.test(n.text)),false,'No stale associated format error after valid-shaped edit');
   assert.equal(invalid.focused,true,'Local incomplete-number submission focuses the retained input');
   assert.equal(invalid.invalid,'true','Incomplete number marked invalid after explicit Find');
   assert.ok(invalid.associated.some(n=>n.visible&&/case number|SV-SUP/i.test(n.text)),'Visible format correction is associated with lookup input');
  }finally{await context.close();}
 }finally{await browser.close();}
});
