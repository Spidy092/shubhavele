import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

// Actual Gallery refresh/error and button helper. The contact sheet and focus
// target on success are inert fixture DOM; only fake empty metadata/rejection.
test('native gallery retry preserves keyboard recovery without stealing moved focus',async t=>{
 const source=await readFile(new URL('../studio-source/gallery/index.mjs',import.meta.url),'utf8');
 const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
 const helpers=between('const E=','const panelText=');
 const refresh=between(' async function refresh(){',' function sync(');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 let context;
 t.after(async()=>{try{await context?.close()}finally{await browser.close()}});
 context=await browser.newContext({offline:true,viewport:{width:390,height:900},acceptDownloads:false});
 const outbound=[],errors=[],downloads=[];
 await context.route('**/*',route=>{outbound.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
 await page.setContent('<button type="button" id="outside">Outside fixture</button><main id="fixture"></main>');
 await page.evaluate(({helpers,refresh})=>{
  const body=helpers+'\n'+
   "const root=document.querySelector('#fixture'),pending=[];let active=true,renderTicket=0,photos=[],albumSource=null;\n"+
   "const ctx={getAlbumSource:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),listPhotos:()=>{throw Error('Unexpected real read fallback')}};\n"+
   "const draw=()=>root.replaceChildren(E('p',{text:'Fictional empty contact sheet'}),E('select',{'aria-label':'Filter by ceremony'},[E('option',{value:'',text:'All ceremonies'})]));\n"+
   refresh+'\n'+
   "window.beginFictionalRefresh=()=>{void refresh()};window.failFictionalRefresh=()=>pending.at(-1).reject(Error('Fictional metadata unavailable'));window.completeFictionalRefresh=()=>pending.at(-1).resolve({photos:[]});window.fictionalReadCount=()=>pending.length;";
  Function(body)();
 },{helpers,refresh});
 const retry=page.getByRole('button',{name:'Retry contact sheet',exact:true});
 const retryPending=page.getByRole('button',{name:'Retrying contact sheet…',exact:true});
 const outside=page.getByRole('button',{name:'Outside fixture',exact:true});
 const ceremony=page.getByRole('combobox',{name:'Filter by ceremony'});
 const count=()=>page.evaluate(()=>window.fictionalReadCount());
 const fail=()=>page.evaluate(()=>window.failFictionalRefresh());
 const complete=()=>page.evaluate(()=>window.completeFictionalRefresh());
 const focusIs=loc=>loc.evaluate(el=>document.activeElement===el);
 await page.evaluate(()=>window.beginFictionalRefresh());assert.equal(await count(),1);await fail();
 await retry.waitFor({state:'visible'});
 assert.match(await page.getByRole('alert').textContent(),/Fictional metadata unavailable/);
 await retry.focus();await page.keyboard.press('Enter');await retryPending.waitFor({state:'visible'});
 assert.equal(await retryPending.getAttribute('aria-disabled'),'true');assert.equal(await count(),2);
 assert.equal(await focusIs(retryPending),true);await page.keyboard.press('Space');await page.keyboard.press('Enter');
 assert.equal(await count(),2,'pending keyboard repeat must not start a second retry');
 await fail();await retry.waitFor({state:'visible'});assert.equal(await focusIs(retry),true);
 await page.keyboard.press('Enter');await retryPending.waitFor({state:'visible'});await complete();
 await ceremony.waitFor({state:'visible'});assert.equal(await focusIs(ceremony),true);
 assert.equal(await ceremony.inputValue(),'');
 await page.evaluate(()=>window.beginFictionalRefresh());await fail();await retry.waitFor({state:'visible'});
 await retry.focus();await page.keyboard.press('Enter');await retryPending.waitFor({state:'visible'});
 await outside.focus();await complete();await ceremony.waitFor({state:'visible'});
 assert.equal(await focusIs(outside),true);assert.equal(await focusIs(ceremony),false);assert.equal(await count(),5);
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
});
