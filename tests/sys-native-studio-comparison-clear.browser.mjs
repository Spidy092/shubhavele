import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {filterPhotos} from '../studio-source/gallery/model.mjs';

// Native filter/clear controls and redraw focus logic; inert metadata rows only.
// The row list is a fixture, not actual mounted Gallery/media or customer picks.
test('native comparison clear preserves current view and only moves its own focus',async t=>{
 const source=await readFile(new URL('../studio-source/gallery/index.mjs',import.meta.url),'utf8');
 const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
 const line=part=>{const lines=source.split('\n').filter(l=>l.includes(part));assert.equal(lines.length,1,part);return lines[0]};
 const helpers=between('const E=','const safeSrc'),redraw=between(' function redrawKeepingFocus',' function roleButton');
 const prefix=between(' function draw(){','  const shell=');
 const groups=line('const groups=[...new Set(photos.map'),controls=line("shell.append(E('div',{class:'pg-filters'}");
 const row=line("if(filtered.length>24)shell.append"),pager=row.slice(row.indexOf('if(filtered.length>24)'),-1);
 const clearId=line('function clearId(a)');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 let context;
 t.after(async()=>{try{await context?.close()}finally{await browser.close()}});
 context=await browser.newContext({offline:true,viewport:{width:390,height:900},acceptDownloads:false});
 const outbound=[],errors=[],downloads=[];
 await context.route('**/*',route=>{outbound.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
 await page.setContent('<button type="button" id="outside">Outside fixture</button><main id="fixture"></main>');
 const make=(ceremony,n)=>Array.from({length:n},(_,i)=>({id:ceremony+'-'+i,ceremony}));
 const initial=[...make('Earlier',2),...make('Current',30)];
 await page.evaluate(({helpers,redraw,prefix,groups,controls,pager,clearId,model,initial})=>{
  const body=helpers+'\n'+model+'\n'+redraw+'\n'+clearId+'\n'+
   "const root=document.querySelector('#fixture'),fixedState={family:['Earlier-1'],couple:['Current-0'],approvals:[]},state=()=>fixedState;\n"+
   "let photos=initial,active=true,group='Current',filter='unpicked',page=2,compare=['Earlier-0','Earlier-1'];\n"+
   "const openProof=()=>{throw Error('No proof/media actions in this fixture')};\n"+
   "const notice=text=>root.querySelector('[data-gallery-status]').textContent=text;\n"+
   prefix+"\nconst shell=E('section'),status=E('p',{'data-gallery-status':'',role:'status'});\n"+
   groups+'\n'+controls+'\n'+
   "const list=E('ul',{'data-fixture-rows':''},filtered.slice((page-1)*24,page*24).map(p=>E('li',{text:p.id})));shell.append(list);\n"+
   pager+"\nroot.replaceChildren(shell);}\n"+
   "window.seedFictionalComparison=ids=>{compare=ids;draw()};window.fixtureState=()=>({group,filter,page,compare:[...compare],family:[...fixedState.family],couple:[...fixedState.couple]});draw();";
  Function('initial',body)(initial);
 },{helpers,redraw,prefix,groups,controls,pager,clearId,model:filterPhotos.toString(),initial});
 const ceremony=page.getByRole('combobox',{name:'Filter by ceremony'}),selection=page.getByRole('combobox',{name:'Filter by selection'});
 const clear=page.getByRole('button',{name:'Clear comparison',exact:true}),open=page.locator('[data-gallery-open-compare]');
 const rows=page.locator('[data-fixture-rows] li'),summary=page.locator('[data-gallery-page-summary]');
 const outside=page.getByRole('button',{name:'Outside fixture'});
 const view=()=>page.evaluate(()=>window.fixtureState());
 const focusIs=loc=>loc.evaluate(el=>document.activeElement===el);
 const stable={group:'Current',filter:'unpicked',page:2,family:['Earlier-1'],couple:['Current-0']};
 const expectedRows=Array.from({length:5},(_,i)=>'Current-'+(25+i));
 assert.deepEqual(await view(),{...stable,compare:['Earlier-0','Earlier-1']});
 assert.deepEqual(await rows.allTextContents(),expectedRows);assert.equal(await summary.textContent(),'Page 2 of 2');
 assert.equal(await open.textContent(),'Compare (2/2)');assert.equal(await open.isEnabled(),true);assert.equal(await clear.isEnabled(),true);
 await clear.focus();await page.keyboard.press('Enter');
 assert.deepEqual(await view(),{...stable,compare:[]});assert.equal(await selection.inputValue(),'unpicked');assert.equal(await ceremony.inputValue(),'Current');
 assert.deepEqual(await rows.allTextContents(),expectedRows);assert.equal(await summary.textContent(),'Page 2 of 2');
 assert.equal(await clear.isDisabled(),true);assert.equal(await open.isDisabled(),true);assert.equal(await open.textContent(),'Compare (0/2)');
 assert.equal(await focusIs(selection),true);assert.equal(await page.getByRole('status').textContent(),'Comparison cleared.');
 await page.evaluate(()=>window.seedFictionalComparison(['Earlier-0']));
 assert.equal(await open.textContent(),'Compare (1/2)');assert.equal(await clear.isEnabled(),true);
 await outside.focus();await clear.evaluate(el=>el.click());assert.equal(await focusIs(outside),true);
 assert.deepEqual(await view(),{...stable,compare:[]});assert.equal(await clear.isDisabled(),true);
 assert.deepEqual(await rows.allTextContents(),expectedRows);assert.equal(await summary.textContent(),'Page 2 of 2');
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
});
