import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';

const dist=fileURLToPath(new URL('../dist/',import.meta.url));
const origin='http://127.0.0.1:19991',catalogue=origin+'/save-the-date/';
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.json':'application/json'};

test('Save the Date catalogue retains a public category on a fresh Back document, not a new entry',{timeout:150000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-back-forward-cache','--mute-audio']});
 try{
  const unexpected=[],errors=[],documents=[];
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const serve=async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+url.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/\.(mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort('blockedbyclient');
   const rel=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,file=resolve(dist,'.'+rel);
   if(!file.startsWith(resolve(dist)+'/'))return route.abort();
   if(req.resourceType()==='document')documents.push(url.pathname);
   try{return route.fulfill({status:200,body:await fs.readFile(file),contentType:types[extname(file)]||'application/octet-stream'});}
   catch{return route.fulfill({status:404,body:''});}
  };
  await ctx.route('**/*',serve);
  await ctx.addInitScript(()=>{window.fixtureDocumentMarker=Math.random().toString(36);});
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
  const group=p.getByRole('group',{name:'Filter designs'}),garden=group.getByRole('button',{name:'Garden',exact:true}),all=group.getByRole('button',{name:'All designs',exact:true});
  const visible=p.locator('[data-svt-category]:visible'),count=p.locator('[data-svt-count]');
  const expectAll=async()=>{await all.waitFor();assert.equal(await all.getAttribute('aria-pressed'),'true');assert.equal(await visible.count(),7);assert.equal(await count.innerText(),'7 designs');};
  const expectGarden=async()=>{await garden.waitFor();assert.equal(await garden.getAttribute('aria-pressed'),'true');assert.equal(await all.getAttribute('aria-pressed'),'false');assert.equal(await visible.count(),3);assert.equal(await count.innerText(),'3 designs');assert.deepEqual(await visible.evaluateAll(ns=>ns.map(n=>n.dataset.svtCategory)),['Garden','Garden','Garden']);};
  await p.goto(catalogue);await expectAll();
  const originalStorage=await p.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}));
  await p.evaluate(()=>history.replaceState({...history.state,fixtureUnrelated:'preserved'},''));
  await garden.focus();await p.keyboard.press('Enter');await expectGarden();
  assert.ok(await garden.evaluate(b=>document.activeElement===b));
  const firstDocument=await p.evaluate(()=>window.fixtureDocumentMarker);
  const rose=visible.filter({has:p.getByRole('heading',{name:'Rose Post',exact:true})});
  assert.equal(await rose.getAttribute('href'),'/save-the-date/rose-post/');
  await rose.focus();await p.keyboard.press('Enter');await p.waitForURL(origin+'/save-the-date/rose-post/');
  assert.equal(await p.locator('h1').innerText(),'Rose Post');
  await p.goBack();await group.waitFor();
  const returned=await p.evaluate(()=>({marker:window.fixtureDocumentMarker,type:performance.getEntriesByType('navigation')[0].type,pressed:[...document.querySelectorAll('[data-svt-filter][aria-pressed=true]')].map(x=>x.dataset.svtFilter),visible:[...document.querySelectorAll('[data-svt-category]:not([hidden])')].length,count:document.querySelector('[data-svt-count]').textContent}));
  console.log('Fresh Back document:',returned.type,returned.pressed.join(','),returned.visible,returned.count);
  assert.notEqual(returned.marker,firstDocument);assert.equal(returned.type,'back_forward');await expectGarden();
  assert.equal(await p.evaluate(()=>history.state.fixtureUnrelated),'preserved');
  await p.reload();await expectGarden();
  // Malformed/outdated values do not select anything outside the known button set.
  await p.evaluate(()=>history.replaceState({...history.state,shvSaveDateCategory:'fictional-invalid-category'},''));
  await p.reload();await expectAll();assert.equal(await p.evaluate(()=>history.state.fixtureUnrelated),'preserved');
  await garden.focus();await p.keyboard.press('Enter');await expectGarden();
  await rose.focus();await p.keyboard.press('Enter');await p.waitForURL(origin+'/save-the-date/rose-post/');
  // The explicit All Save the Dates link opens a new catalogue history entry.
  await p.getByRole('link',{name:'All Save the Dates',exact:true}).press('Enter');await p.waitForURL(catalogue);await expectAll();
  await garden.press('Enter');await expectGarden();await all.press('Enter');await expectAll();
  // Browser history can carry structured-cloned non-record values. Do not
  // replace unrelated Map or Date state with an ordinary object to save a filter.
  await p.evaluate(()=>history.replaceState(new Map([['fixture','unchanged']]),''));
  await garden.press('Enter');await expectGarden();
  const mapPreserved=await p.evaluate(()=>history.state instanceof Map&&history.state.get('fixture')==='unchanged'&&history.state.size===1);
  await all.press('Enter');await expectAll();
  await p.evaluate(()=>history.replaceState(new Date('2028-02-29T00:00:00Z'),''));
  await garden.press('Enter');await expectGarden();
  const datePreserved=await p.evaluate(()=>history.state instanceof Date&&history.state.toISOString()==='2028-02-29T00:00:00.000Z');
  console.log('Non-record history preserved:',{mapPreserved,datePreserved});
  assert.deepEqual({mapPreserved,datePreserved},{mapPreserved:true,datePreserved:true});
  await p.reload();await expectAll();
  assert.equal(await p.evaluate(()=>history.state instanceof Date&&history.state.toISOString()==='2028-02-29T00:00:00.000Z'),true);
  assert.deepEqual(await p.evaluate(()=>({local:localStorage.length,session:sessionStorage.length})),originalStorage);
  assert.equal(new URL(p.url()).search,'');
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  const noJS=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:844}});
  await noJS.route('**/*',serve);const np=await noJS.newPage();await np.goto(catalogue);
  assert.equal(await np.locator('[data-svt-filters]').isVisible(),false);
  assert.equal(await np.locator('[data-svt-category]:visible').count(),7);
  assert.equal(await np.locator('[data-svt-count]').innerText(),'7 designs');
  assert.deepEqual(unexpected,[]);await noJS.close();await ctx.close();
 }finally{await browser.close();}
});
