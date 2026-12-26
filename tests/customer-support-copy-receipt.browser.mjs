import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from '@playwright/test';
import { supportFixture } from './fixtures/customer-support-local.mjs';

// Actual compiled ordinary support route with isolated fictional clipboard observer.
// No real clipboard, external requests, team access, or new authority.
const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png'};
const capture=process.env.SUPPORT_COPY_CAPTURE;
test('copy only the displayed private case number, without another request',{timeout:180000},async t=>{
 let fixture;
 const apiCalls=[],unexpected=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const permitted=(req.method==='GET'&&(url.pathname==='/api/auth/get-session'||url.pathname==='/api/support/requests'||/^\/api\/support\/requests\/SV-SUP-[A-F0-9]{8}$/.test(url.pathname)))||(req.method==='POST'&&url.pathname==='/api/support/requests');
    if(!permitted||!fixture){unexpected.push(req.method+' '+url.pathname);res.writeHead(404);res.end();return;}
    apiCalls.push([req.method,url.pathname]);
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   let path=resolve(dist,'.'+decodeURIComponent(url.pathname));
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(await readFile(path));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>server.close(r)));
 const origin='http://127.0.0.1:'+server.address().port;
 fixture=await supportFixture(t,{origin});
 const account=await fixture.account('copy-receipt-browser');
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await context.addInitScript(()=>{
  const sample={writes:[],mode:'success',resolve:null};
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
   writeText(text){
    sample.writes.push(text);
    if(sample.mode==='denied')return Promise.reject(new Error('fictional clipboard unavailable'));
    if(sample.mode==='held')return new Promise(r=>{sample.resolve=r});
    return Promise.resolve();
   }
  }});
  window.copyFixture=sample;
 });
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){unexpected.push(u.origin);return r.abort();}return r.continue();});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const at=account.cookie.indexOf('=');
 await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.goto(origin+'/app/support/',{waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 await page.locator('#support-category').selectOption('platform_technical');
 await page.locator('#support-subject').fill('Fictional receipt question');
 await page.locator('#support-message').fill('Fictional example for checking my private receipt.');
 await page.locator('#support-send').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 const caseNumber=page.locator('#support-receipt-code'),copy=page.locator('#support-copy-number'),feedback=page.locator('#support-copy-status');
 const code=(await caseNumber.textContent()).trim();
 assert.match(code,/^SV-SUP-[A-F0-9]{8}$/);
 assert.deepEqual(await page.evaluate(()=>window.copyFixture.writes),[]);
 await page.locator('#support-refresh').click();
 await page.locator('#support-history-list').waitFor({state:'visible'});
 assert.equal(await caseNumber.textContent(),code);
 assert.equal(await page.locator('#support-history-list li').count(),1);
 assert.match(await page.locator('#support-history-list li').textContent(),/^Submitted · /);
 assert.deepEqual(await page.evaluate(()=>window.copyFixture.writes),[]);
 if(capture){await mkdir(capture,{recursive:true});await caseNumber.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(capture,'receipt-390.png'),fullPage:true});}
 assert.equal(await copy.count(),1,'No explicit copy case number action');
 assert.equal(await copy.isVisible(),true);
 assert.equal(await copy.textContent(),'Copy case number');
 assert.equal(await feedback.getAttribute('role'),'status');
 // Exact ordinary receipt remains readable; no additional GET/POST during layout checks.
 for(const width of [320,360,390,768,1440])for(const scale of [100,200]){
  await page.setViewportSize({width,height:900});
  const style=await page.addStyleTag({content:'html{font-size:'+scale+'% !important}'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'/'+scale+' document bounds');
  for(const selector of ['#support-receipt-code','#support-history-list li','#support-copy-number','#support-refresh']){
   const locator=page.locator(selector);
   assert.equal(await locator.isVisible(),true);
   assert.ok(await locator.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1}),selector+' '+width+'/'+scale+' bounds');
  }
  await page.locator('#support-code').focus();await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'support-find');
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'support-copy-number');
  assert.ok(await copy.evaluate(e=>getComputedStyle(e).outlineStyle!=='none'));
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'support-refresh');
  if(capture&&width===320&&scale===200){await copy.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(capture,'receipt-320-200.png'),fullPage:true});}
  await style.evaluate(e=>e.remove());
 }
 await page.setViewportSize({width:390,height:844});
 const before=apiCalls.length;
 await copy.focus();await page.keyboard.press('Enter');
 await feedback.getByText('Case number copied.',{exact:true}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.copyFixture.writes),[code]);
 assert.equal(await caseNumber.textContent(),code);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'support-copy-number');
 assert.equal(apiCalls.length,before);
 if(capture){await copy.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(capture,'receipt-copy-success-390.png')});}
 await page.evaluate(()=>window.copyFixture.mode='denied');await copy.click();
 await feedback.getByText('Could not copy automatically. Select and copy the case number above.',{exact:true}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.copyFixture.writes),[code,code]);
 assert.equal(await caseNumber.textContent(),code);
 assert.equal(apiCalls.length,before);
 if(capture)await page.screenshot({path:resolve(capture,'receipt-copy-fallback-390.png')});
 await page.evaluate(()=>window.copyFixture.mode='held');await copy.click();
 await page.waitForFunction(()=>window.copyFixture.resolve!==null);
 await page.locator('#support-code').fill('SV-SUP-');
 assert.equal(await page.locator('#support-receipt').isVisible(),false);
 await page.evaluate(()=>window.copyFixture.resolve());
 assert.equal(await feedback.textContent(),'');
 assert.equal(await copy.isVisible(),false);
 assert.equal(await page.locator('#support-code').inputValue(),'SV-SUP-');
 assert.deepEqual(await page.evaluate(()=>window.copyFixture.writes),[code,code,code]);
 assert.equal(apiCalls.length,before);
 assert.equal((await fixture.db.prepare('SELECT count(*) n FROM support_intake_requests').first()).n,1);
 assert.equal((await fixture.db.prepare('SELECT count(*) n FROM support_intake_events').first()).n,1);
 assert.equal(apiCalls.filter(([m,p])=>m==='POST'&&p==='/api/support/requests').length,1);
 assert.equal(apiCalls.filter(([m,p])=>m==='GET'&&p==='/api/support/requests/'+code).length,1);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 await context.close();
});

// Pure presentation invariant for the real renderer on a distinct valid
// fictional receipt. No second HTTP request, account or clipboard operation.
test('replacing the displayed receipt invalidates previous copy feedback and pending generation',async()=>{
 const source=await readFile(new URL('../src/lib/customer-support-client.ts',import.meta.url),'utf8');
 const start=source.indexOf('function renderCase('),end=source.indexOf('function knownError(',start);
 assert.ok(start>=0&&end>start);
 const helper=source.match(/function resetCopyState\(\)\{[^\n]*\}/)?.[0]||'';
 const {transformSync}=await import('esbuild');
 const renderer=transformSync(helper+'\n'+source.slice(start,end),{loader:'ts',target:'es2022'}).code;
 const make=Function(`
  const number=/^SV-SUP-[A-F0-9]{8}$/,labels={platform_technical:'Platform technical support'},states={submitted:'Submitted'};
  const validTime=Number.isSafeInteger,time=String,renderHistory=()=>{};
  const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{textContent:'',hidden:false,focus(){}});return elements.get(id)};
  const code={},receipt={hidden:false},copyStatus={textContent:'Case number copied.'};
  let displayed='SV-SUP-00000001',copyGeneration=7,copying=true;
  `+renderer+`
  return {renderCase,view:()=>({displayed,copyGeneration,copying,feedback:copyStatus.textContent,number:get('support-receipt-code').textContent})};
 `);
 const f=make();
 f.renderCase({acknowledgementCode:'SV-SUP-00000002',category:'platform_technical',subject:'Fictional presentation only',state:'submitted',
  createdAt:1,updatedAt:1,closedAt:null,resolutionNote:null,authorizesCharge:false,guaranteesDeadline:false,notice:'Fictional receipt'});
 assert.deepEqual(f.view(),{displayed:'SV-SUP-00000002',copyGeneration:8,copying:false,feedback:'',number:'SV-SUP-00000002'});
});
