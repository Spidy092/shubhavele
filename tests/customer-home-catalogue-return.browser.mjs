import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';

const dist=fileURLToPath(new URL('../dist/',import.meta.url));
const origin='http://127.0.0.1:19992', catalogue=origin+'/#collection';
const demoPath='/invitations/emerald-arch/';
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json','.svg':'image/svg+xml'};

test('home catalogue retains a public occasion on a fresh Back document, not a new entry',{timeout:150000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-back-forward-cache','--mute-audio']});
 try{
  const unexpected=[],errors=[],documents=[];
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  const serve=async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+url.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(?:audio|art|brand|music|media)\//.test(url.pathname)||/\.(mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort('blockedbyclient');
   if(url.search||!(url.pathname==='/'||url.pathname===demoPath||/^\/_astro\/[A-Za-z0-9._-]+\.(js|css|woff2?|svg|json)$/.test(url.pathname))){unexpected.push(url.pathname);return route.abort();}
   const rel=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,file=resolve(dist,'.'+rel);
   if(!file.startsWith(resolve(dist)+'/'))return route.abort();
   if(req.resourceType()==='document')documents.push(url.pathname);
   try{return route.fulfill({status:200,body:await fs.readFile(file),contentType:types[extname(file)]||'application/octet-stream'});}
   catch{return route.fulfill({status:404,body:''});}
  };
  await ctx.route('**/*',serve);
  await ctx.addInitScript(()=>{window.fixtureDocumentMarker=Math.random().toString(36);});
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
  const group=p.getByRole('group',{name:'Filter by occasion'}),wedding=group.locator('button[data-filter="wedding"]'),all=group.locator('button[data-filter="all"]');
  const cards=p.locator('.invite-grid article[data-category]'),visible=p.locator('.invite-grid article[data-category]:visible'),count=p.locator('[data-filter-result]');
  let weddingCount;
  const expectAll=async()=>{await all.waitFor();assert.equal(await all.getAttribute('aria-pressed'),'true');assert.equal(await visible.count(),29);assert.equal(await count.textContent(),'29 shown');};
  const expectWedding=async()=>{await wedding.waitFor();assert.equal(await wedding.getAttribute('aria-pressed'),'true');assert.equal(await all.getAttribute('aria-pressed'),'false');assert.equal(await visible.count(),weddingCount);assert.equal(await count.textContent(),weddingCount+' shown');assert.ok(await visible.evaluateAll(ns=>ns.every(n=>n.dataset.category==='wedding')));};
  await p.goto(catalogue);await expectAll();
  weddingCount=await cards.evaluateAll(ns=>ns.filter(n=>n.dataset.category==='wedding').length);
  assert.ok(weddingCount>0&&weddingCount<29);
  await p.evaluate(()=>history.replaceState({...history.state,fixtureUnrelated:'preserved'},''));
  const storage=await p.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}));
  await wedding.focus();await p.keyboard.press('Enter');await expectWedding();
  assert.ok(await wedding.evaluate(b=>document.activeElement===b));
  assert.deepEqual(await p.evaluate(()=>({local:localStorage.length,session:sessionStorage.length})),storage);
  const firstDocument=await p.evaluate(()=>window.fixtureDocumentMarker);
  const demo=visible.locator('a.invite-link[href="'+demoPath+'"]');assert.equal(await demo.count(),1);
  await demo.focus();await p.keyboard.press('Enter');await p.waitForURL(origin+demoPath);
  await p.waitForLoadState('load');assert.match(await p.title(),/Emerald Arch/);
  await p.goBack();await group.waitFor();
  const returned=await p.evaluate(()=>({marker:window.fixtureDocumentMarker,type:performance.getEntriesByType('navigation')[0].type,pressed:[...document.querySelectorAll('[data-filter][aria-pressed=true]')].map(x=>x.dataset.filter),visible:[...document.querySelectorAll('.invite-grid article[data-category]:not([hidden])')].length,count:document.querySelector('[data-filter-result]').textContent}));
  console.log('Fresh Back document:',JSON.stringify({...returned,expectedCount:weddingCount,documents}));
  assert.notEqual(returned.marker,firstDocument);assert.equal(returned.type,'back_forward');await expectWedding();
  assert.equal(await p.evaluate(()=>history.state.fixtureUnrelated),'preserved');
  await p.reload();await expectWedding();
  await p.evaluate(()=>history.replaceState({...history.state,shvHomeCatalogueCategory:'fictional-invalid-occasion'},''));
  await p.reload();await expectAll();assert.equal(await p.evaluate(()=>history.state.fixtureUnrelated),'preserved');
  await wedding.focus();await p.keyboard.press('Enter');await expectWedding();
  await demo.focus();await p.keyboard.press('Enter');await p.waitForURL(origin+demoPath);
  await p.getByRole('link',{name:'Browse more invitations',exact:true}).press('Enter');
  await p.waitForURL(catalogue);await expectAll();
  await wedding.press('Enter');await expectWedding();await all.press('Enter');await expectAll();
  await p.evaluate(()=>history.replaceState(new Map([['fixture','unchanged']]),''));
  await wedding.press('Enter');await expectWedding();
  const mapPreserved=await p.evaluate(()=>history.state instanceof Map&&history.state.get('fixture')==='unchanged'&&history.state.size===1);
  await all.press('Enter');await expectAll();
  await p.evaluate(()=>history.replaceState(new Date('2028-02-29T00:00:00Z'),''));
  await wedding.press('Enter');await expectWedding();
  const datePreserved=await p.evaluate(()=>history.state instanceof Date&&history.state.toISOString()==='2028-02-29T00:00:00.000Z');
  assert.deepEqual({mapPreserved,datePreserved},{mapPreserved:true,datePreserved:true});
  await p.reload();await expectAll();
  assert.equal(await p.evaluate(()=>history.state instanceof Date&&history.state.toISOString()==='2028-02-29T00:00:00.000Z'),true);
  assert.equal(new URL(p.url()).search,'');
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  const noJS=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:844},serviceWorkers:'block'});
  await noJS.route('**/*',serve);const np=await noJS.newPage();await np.goto(catalogue);
  assert.equal(await np.locator('[data-filters-wrap]').isVisible(),false);
  assert.equal(await np.locator('.invite-grid article[data-category]:visible').count(),29);
  assert.deepEqual(unexpected,[]);await noJS.close();await ctx.close();
 }finally{await browser.close();}
});
