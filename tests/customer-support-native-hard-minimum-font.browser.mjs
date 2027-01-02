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
test('complete native long support subject reflows at a measured hard minimum font size of 32 CSS px',{timeout:120000},async t=>{
 let fixture,browser,context,exactLookupPath=null;
 const apiCalls=[],unexpected=[],pageErrors=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const permitted=(req.method==='GET'&&(url.pathname==='/api/auth/get-session'||url.pathname==='/api/support/requests'||(exactLookupPath!==null&&url.pathname===exactLookupPath)))||(req.method==='POST'&&url.pathname==='/api/support/requests');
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
 const account=await fixture.account('long-subject-browser');
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 const openBrowser=async enlarged=>{
  browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio',...(enlarged?['--blink-settings=defaultFontSize=32,minimumFontSize=32']:[])]});
  context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){unexpected.push(u.origin);return r.abort();}return r.continue();});
  const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>pageErrors.push(e.message));
  await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),enlarged?32:16,'actual browser default font preference in blank page');
  const at=account.cookie.indexOf('=');
  await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
  await page.goto(origin+'/app/support/',{waitUntil:'load'});
  await page.locator('#support-private').waitFor({state:'visible'});
  return page;
 };
 let page=await openBrowser(false);
 // Native intake accepts 3–160 trimmed characters, no space requirement.
 // A long opaque fictional booking/reference-like subject must remain legible.
 const subject='FictionalReference'.repeat(7);assert.equal(subject.length,126);
 await page.locator('#support-category').selectOption('platform_technical');
 await page.locator('#support-subject').fill(subject);
 await page.locator('#support-message').fill('Fictional fixture for checking the complete private support subject.');
 assert.equal(await page.locator('#support-subject').inputValue(),subject);
 await page.locator('#support-send').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 const code=(await page.locator('#support-receipt-code').textContent()).trim();
 assert.match(code,/^SV-SUP-[A-F0-9]{8}$/);
 exactLookupPath='/api/support/requests/'+encodeURIComponent(code);
 // Real Chromium hard-minimum preference, not stylesheet editing, CSS zoom,
 // document scale or physical device zoom. Measure actual glyphs in both
 // browsers against the SAME real native fictional case.
 const measurements=[];
 const measure=async(page,scale)=>{
 const field=page.locator('#support-receipt-subject');
 assert.equal(await field.textContent(),subject);
 assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),code);
 await page.evaluate(()=>document.fonts.ready);
 const countBefore=apiCalls.length;
 for(const width of [320,390]){
  await page.setViewportSize({width,height:900});
  const result=await field.evaluate(e=>{
   const b=e.getBoundingClientRect(),card=e.closest('#support-receipt').getBoundingClientRect();
   const range=document.createRange();range.selectNodeContents(e);
   const parts=Array.from(range.getClientRects(),r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width}));
   const text=e.firstChild;
   if(!text||text.nodeType!==Node.TEXT_NODE||!text.textContent?.startsWith('F'))throw Error('expected exact fictional subject text node');
   const glyphRange=document.createRange();glyphRange.setStart(text,0);glyphRange.setEnd(text,1);
   const glyph=glyphRange.getBoundingClientRect();
   const inField=parts.length>0&&parts.every(r=>r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1);
   const inCard=parts.every(r=>r.left>=card.left-1&&r.right<=card.right+1);
   const inViewport=parts.every(r=>r.left>=-1&&r.right<=innerWidth+1);
   const lineOverlap=parts.some((r,i)=>parts.slice(i+1).some(q=>Math.abs(q.top-r.top)>1&&Math.min(q.bottom,r.bottom)-Math.max(q.top,r.top)>1));
   return {inField,inCard,inViewport,lineOverlap,lineHeight:getComputedStyle(e).lineHeight,textWidth:e.scrollWidth,fieldWidth:e.clientWidth,wrap:getComputedStyle(e).overflowWrap,
    fontSize:getComputedStyle(e).fontSize,rootFontSize:getComputedStyle(document.documentElement).fontSize,
    bodyFontSize:getComputedStyle(document.body).fontSize,parentFontSize:getComputedStyle(e.parentElement).fontSize,
    zoom:getComputedStyle(e).zoom,glyphWidth:glyph.width,glyphHeight:glyph.height,
    field:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},parts,documentWidth:document.documentElement.scrollWidth};
  });
  measurements.push({width,scale,textMatches:(await field.textContent())===subject,...result});
 }
 assert.equal(apiCalls.length,countBefore,'layout changes never make a request');
 };
 await measure(page,100);
 await context.close();await browser.close();context=null;browser=null;
 page=await openBrowser(true);
 const lookupBefore=apiCalls.filter(([method,path])=>method==='GET'&&path===exactLookupPath).length;
 await page.locator('#support-code').fill(code);
 await page.locator('#support-find').click();
 await page.locator('#support-receipt').waitFor({state:'visible'});
 assert.equal(apiCalls.filter(([method,path])=>method==='GET'&&path===exactLookupPath).length,lookupBefore+1,'same exact native case read');
 await measure(page,200);
 const rows=(await fixture.db.prepare('SELECT requester_id,subject FROM support_intake_requests').all()).results;
 assert.deepEqual(rows,[{requester_id:account.id,subject}]);
 assert.equal((await fixture.db.prepare('SELECT count(*) n FROM support_intake_events').first()).n,1);
 assert.equal(apiCalls.filter(([method,path])=>method==='POST'&&path==='/api/support/requests').length,1);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 t.diagnostic('Complete fictional subject text and actual paint-range geometry: '+JSON.stringify(measurements));
 assert.equal(measurements.length,4,'collect both viewport probes in each actual browser before evaluating');
 assert.deepEqual(measurements.filter(m=>(m.scale===100&&m.fontSize!=='16px')||Number(m.zoom)!==1||!m.textMatches||m.glyphWidth<=0||m.glyphHeight<=0),[],
  'Native ordinary baseline and complete paintable subject must remain intact, without CSS zoom');
 // CSSOM may report the original author-specified px despite a hard minimum.
 // Do not mistake that alone for real enlargement: compare actual measured
 // glyph dimensions in the same receipt text and viewport (rounding only).
 for(const width of [320,390]){
  const base=measurements.find(m=>m.scale===100&&m.width===width),big=measurements.find(m=>m.scale===200&&m.width===width);
  assert.ok(big&&base&&parseFloat(big.rootFontSize)===32&&[16,32].includes(parseFloat(big.fontSize)), 'actual loaded page preferences and measured CSSOM subject font');
  const ratio=[big.glyphWidth/base.glyphWidth,big.glyphHeight/base.glyphHeight];
  assert.ok(ratio.every(x=>x>=1.9&&x<=2.1),'actual receipt glyph width and height must both double: '+JSON.stringify({width,ratio}));
 }
 // Specific observed field/card/viewport bounds matter, not only document
 // overflow (a clipped or overflowing text fragment can evade that check).
 assert.deepEqual(measurements.filter(m=>!m.inField||!m.inCard||!m.inViewport||m.lineOverlap||m.textWidth>m.fieldWidth+1),[],
  'Every painted subject fragment and content width must fit its actual receipt field');
});
