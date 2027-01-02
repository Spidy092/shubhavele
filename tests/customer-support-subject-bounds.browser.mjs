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
test('complete valid long support subject stays readable inside its receipt field at narrow and enlarged text',{timeout:120000},async t=>{
 let fixture,browser,context;
 const apiCalls=[],unexpected=[],pageErrors=[];
 let servedScaleStyles=0;
 // Native same-origin static stylesheet only, in this disposable proxy.
 // Apply CSS element zoom to the subject and verify actual painted glyph
 // enlargement below. Not physical/browser zoom or a font preference.
 // No wrap rule, production CSS or security setting is injected.
 const scaleCss='\nhtml[data-fixture-support-text-scale="200"] #support-receipt-subject{zoom:2!important;--fixture-support-text-scale:applied}\n';
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const permitted=(req.method==='GET'&&(url.pathname==='/api/auth/get-session'||url.pathname==='/api/support/requests'))||(req.method==='POST'&&url.pathname==='/api/support/requests');
    if(!permitted||!fixture){unexpected.push(req.method+' '+url.pathname);res.writeHead(404);res.end();return;}
    apiCalls.push([req.method,url.pathname]);
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer()),output=Object.fromEntries(response.headers);
    delete output['content-length'];delete output['content-encoding'];
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   let path=resolve(dist,'.'+decodeURIComponent(url.pathname));
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   let bytes=await readFile(path);
   if(url.pathname==='/app/studio.css'){
    servedScaleStyles++;bytes=Buffer.concat([bytes,Buffer.from(scaleCss)]);
   }
   res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(bytes);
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
 const account=await fixture.account('long-subject-browser');
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){unexpected.push(u.origin);return r.abort();}return r.continue();});
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>pageErrors.push(e.message));
 const at=account.cookie.indexOf('=');
 await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
 await page.goto(origin+'/app/support/',{waitUntil:'load'});
 await page.locator('#support-private').waitFor({state:'visible'});
 // Native intake accepts 3–160 trimmed characters, no space requirement.
 // A long opaque fictional booking/reference-like subject must remain legible.
 const subject='FictionalReference'.repeat(7);assert.equal(subject.length,126);
 await page.locator('#support-category').selectOption('platform_technical');
 await page.locator('#support-subject').fill(subject);
 await page.locator('#support-message').fill('Fictional fixture for checking the complete private support subject.');
 assert.equal(await page.locator('#support-subject').inputValue(),subject);
 await page.locator('#support-send').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 const field=page.locator('#support-receipt-subject');
 assert.equal(await field.textContent(),subject);
 assert.match((await page.locator('#support-receipt-code').textContent()).trim(),/^SV-SUP-[A-F0-9]{8}$/);
 await page.evaluate(()=>document.fonts.ready);
 assert.ok(servedScaleStyles>=1,'the native ordinary page loaded the same-origin fixture stylesheet');
 assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-fixture-support-text-scale')),false);
 const countBefore=apiCalls.length,measurements=[];
 for(const width of [320,390])for(const scale of [100,200]){
  await page.setViewportSize({width,height:900});
  // Simulated subject enlargement through CSS element zoom. Only toggle
  // a test-owned attribute activating the same-origin fixture rule above.
  // Measure actual single-glyph geometry, not an assumed computed font size.
  if(scale===200)await page.evaluate(()=>document.documentElement.setAttribute('data-fixture-support-text-scale','200'));
  const result=await field.evaluate(e=>{
   const b=e.getBoundingClientRect(),card=e.closest('#support-receipt').getBoundingClientRect();
   const range=document.createRange();range.selectNodeContents(e);
   const parts=Array.from(range.getClientRects(),r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width}));
   // Same first glyph 'F' of the exact native subject; its CSS viewport
   // rectangle captures actual visual scale independent of line wrapping.
   const text=e.firstChild;
   if(!text||text.nodeType!==Node.TEXT_NODE||!text.textContent?.startsWith('F'))throw Error('expected exact fictional subject text node');
   const glyphRange=document.createRange();glyphRange.setStart(text,0);glyphRange.setEnd(text,1);
   const glyph=glyphRange.getBoundingClientRect();
   const inField=parts.length>0&&parts.every(r=>r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1);
   const inCard=parts.every(r=>r.left>=card.left-1&&r.right<=card.right+1);
   const inViewport=parts.every(r=>r.left>=-1&&r.right<=innerWidth+1);
   return {inField,inCard,inViewport,textWidth:e.scrollWidth,fieldWidth:e.clientWidth,wrap:getComputedStyle(e).overflowWrap,
    fontSize:getComputedStyle(e).fontSize,rootFontSize:getComputedStyle(document.documentElement).fontSize,
    bodyFontSize:getComputedStyle(document.body).fontSize,parentFontSize:getComputedStyle(e.parentElement).fontSize,
    fixtureScaleMarker:getComputedStyle(e).getPropertyValue('--fixture-support-text-scale').trim(),
    zoom:getComputedStyle(e).zoom,glyphWidth:glyph.width,glyphHeight:glyph.height,
    field:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},parts,documentWidth:document.documentElement.scrollWidth};
  });
  measurements.push({width,scale,textMatches:(await field.textContent())===subject,...result});
  if(scale===200)await page.evaluate(()=>document.documentElement.removeAttribute('data-fixture-support-text-scale'));
 }
 assert.equal(apiCalls.length,countBefore,'layout changes never make a request');
 const rows=(await fixture.db.prepare('SELECT requester_id,subject FROM support_intake_requests').all()).results;
 assert.deepEqual(rows,[{requester_id:account.id,subject}]);
 assert.equal((await fixture.db.prepare('SELECT count(*) n FROM support_intake_events').first()).n,1);
 assert.equal(apiCalls.filter(([method,path])=>method==='POST'&&path==='/api/support/requests').length,1);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('Complete fictional subject text and actual paint-range geometry: '+JSON.stringify(measurements));
 assert.equal(measurements.length,4,'collect every specified probe before checking the oracle');
 assert.deepEqual(measurements.filter(m=>(m.scale===100&&m.fontSize!=='16px')||m.fixtureScaleMarker!==(m.scale===200?'applied':'')||
  Number(m.zoom)!==(m.scale===200?2:1)||!m.textMatches||m.glyphWidth<=0||m.glyphHeight<=0),[],
  'CSS zoom must apply only to the simulated enlarged subject while the exact native normal font/value remain intact');
 for(const width of [320,390]){
  const normal=measurements.find(m=>m.width===width&&m.scale===100),large=measurements.find(m=>m.width===width&&m.scale===200);
  // Allow sub-pixel rounding/font hinting only, never accept unchanged
  // or substantially smaller glyph geometry as a 200% probe.
  assert.ok(Math.abs(large.glyphWidth/normal.glyphWidth-2)<=0.1&&Math.abs(large.glyphHeight/normal.glyphHeight-2)<=0.1,
   width+' actual enlarged glyph width and height must be 2x: '+JSON.stringify({normalWidth:normal.glyphWidth,normalHeight:normal.glyphHeight,largeWidth:large.glyphWidth,largeHeight:large.glyphHeight}));
 }
 // Specific observed field/card/viewport bounds matter, not only document
 // overflow (a clipped or overflowing text fragment can evade that check).
 assert.deepEqual(measurements.filter(m=>!m.inField||!m.inCard||!m.inViewport||m.textWidth>m.fieldWidth+1),[],
  'Every painted subject fragment and content width must fit its actual receipt field');
});
