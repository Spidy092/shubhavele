import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {filterPhotos} from '../studio-source/gallery/model.mjs';

// Actual draw prefix, filter controls and pager on an inert blank contact sheet.
// Synthetic metadata only; row list is a fixture, not mounted Gallery/media.
test('native gallery filters recover after their selected ceremony disappears',async t=>{
 const source=await readFile(new URL('../studio-source/gallery/index.mjs',import.meta.url),'utf8');
 const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
 const line=part=>{const lines=source.split('\n').filter(l=>l.includes(part));assert.equal(lines.length,1,part);return lines[0]};
 const helpers=between('const E=','const safeSrc');
 const redraw=between(' function redrawKeepingFocus',' function roleButton');
 const prefix=between(' function draw(){','  const shell=');
 const groups=line('const groups=[...new Set(photos.map');
 const controls=line("shell.append(E('div',{class:'pg-filters'}");
 const row=line("if(filtered.length>24)shell.append");
 const pager=row.slice(row.indexOf('if(filtered.length>24)'),-1);
 const clearId=line('function clearId(a)');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 let context;
 t.after(async()=>{try{await context?.close()}finally{await browser.close()}});
 context=await browser.newContext({offline:true,viewport:{width:390,height:900},acceptDownloads:false});
 const outbound=[],errors=[],downloads=[];
 await context.route('**/*',route=>{outbound.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
 await page.setContent('<main id="fixture"></main>');
 const make=(ceremony,n)=>Array.from({length:n},(_,i)=>({id:ceremony+'-'+i,ceremony}));
 const initial=[...make('Gone',30),...make('Reception',30)];
 await page.evaluate(({helpers,redraw,prefix,groups,controls,pager,clearId,model,initial})=>{
  const body=helpers+'\n'+model+'\n'+redraw+'\n'+clearId+'\n'+
   "const root=document.querySelector('#fixture'),state=()=>({family:[],couple:[],approvals:[]});\n"+
   "let photos=initial,active=true,group='',filter='',page=1,compare=[];\n"+
   "const openProof=()=>{throw Error('No proof actions in this fixture')};\n"+
   prefix+"\nconst shell=E('section'),status=E('p',{'data-gallery-status':'',role:'status'});\n"+
   groups+'\n'+controls+'\n'+
   "const list=E('ul',{'data-fixture-rows':''},filtered.slice((page-1)*24,page*24).map(p=>E('li',{text:p.id})));shell.append(list);\n"+
   pager+"\nroot.replaceChildren(shell);}\n"+
   "window.replaceFictionalMetadata=next=>{photos=next;draw()};draw();";
  Function('initial',body)(initial);
 },{helpers,redraw,prefix,groups,controls,pager,clearId,model:filterPhotos.toString(),initial});
 const ceremony=page.getByRole('combobox',{name:'Filter by ceremony'}),selection=page.getByRole('combobox',{name:'Filter by selection'});
 const summary=page.locator('[data-gallery-page-summary]'),rows=page.locator('[data-fixture-rows] li');
 const next=page.getByRole('button',{name:'Next',exact:true}),previous=page.getByRole('button',{name:'Previous',exact:true});
 await ceremony.selectOption('Gone');await selection.selectOption('unpicked');
 await next.click();assert.equal(await summary.textContent(),'Page 2 of 2');assert.equal(await rows.count(),6);
 assert.equal(await rows.first().textContent(),'Gone-24');
 await page.evaluate(nextRows=>window.replaceFictionalMetadata(nextRows),make('Reception',30));
 assert.equal(await ceremony.inputValue(),'');assert.equal(await selection.inputValue(),'unpicked');
 assert.equal(await summary.textContent(),'Page 1 of 2');assert.equal(await previous.isDisabled(),true);
 assert.equal(await rows.count(),24);assert.equal(await rows.first().textContent(),'Reception-0');
 await ceremony.selectOption('Reception');await next.click();assert.equal(await summary.textContent(),'Page 2 of 2');
 await page.evaluate(nextRows=>window.replaceFictionalMetadata(nextRows),[...make('Reception',30),...make('Other',5)]);
 assert.equal(await ceremony.inputValue(),'Reception');assert.equal(await selection.inputValue(),'unpicked');
 assert.equal(await summary.textContent(),'Page 2 of 2');assert.equal(await rows.count(),6);
 assert.equal(await rows.first().textContent(),'Reception-24');
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
});
