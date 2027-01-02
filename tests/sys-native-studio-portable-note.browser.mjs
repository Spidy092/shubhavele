import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {portableHTML} from '../studio-source/album/portable.mjs';

// Inert fictional blank spreads only. Native select changes, never submit/download.
test('portable spread notes describe native requested-changes state without changing notes',async t=>{
 const proof={id:'fictional-proof',number:1,source:'sample',snapshot:{title:'Fictional album',spreads:[{id:'first',title:'First spread'},{id:'second',title:'Second spread'}]}};
 const css=await readFile(new URL('../studio-source/album/style.css',import.meta.url),'utf8');
 const html=portableHTML(proof,()=>'<p>Fictional blank spread</p>',css);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 let context;
 t.after(async()=>{try{await context?.close()}finally{await browser.close()}});
 context=await browser.newContext({offline:true,viewport:{width:320,height:900},acceptDownloads:false});
 const outbound=[],errors=[],downloads=[];
 await context.route('**/*',route=>{outbound.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
 await page.setContent(html);
 const rows=page.locator('[data-page]');assert.equal(await rows.count(),2);
 const decisions=[rows.nth(0).getByRole('combobox'),rows.nth(1).getByRole('combobox')];
 const notes=[rows.nth(0).getByRole('textbox',{name:'Spread notes (required for requested changes)'}),rows.nth(1).getByRole('textbox',{name:'Spread notes (required for requested changes)'})];
 await decisions[0].waitFor({state:'visible'});assert.equal(await page.locator('[data-review-fallback]').isVisible(),false);
 const required=()=>Promise.all(notes.map(n=>n.getAttribute('aria-required')));
 const values=()=>Promise.all(notes.map(n=>n.inputValue()));
 assert.deepEqual(await required(),['false','false']);
 await notes[0].fill('Retained fictional note one');await notes[1].fill('Retained fictional note two');
 await decisions[0].selectOption('changes');assert.deepEqual(await required(),['true','false']);
 await decisions[1].selectOption('changes');assert.deepEqual(await required(),['true','true']);
 await decisions[0].selectOption('approved');assert.deepEqual(await required(),['false','true']);
 await decisions[1].selectOption('');assert.deepEqual(await required(),['false','false']);
 assert.deepEqual(await values(),['Retained fictional note one','Retained fictional note two']);
 assert.deepEqual(await Promise.all(decisions.map(n=>n.inputValue())),['approved','']);
 assert.deepEqual(await Promise.all(notes.map(n=>n.evaluate(el=>el.required))),[false,false]);
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:900});
  const measure=await page.evaluate(()=>({viewport:innerWidth,doc:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('[data-page] select,[data-page] textarea')].map(el=>{const b=el.getBoundingClientRect();return {left:b.left,right:b.right}})}));
  assert.ok(measure.doc<=measure.viewport+1&&measure.controls.every(r=>r.left>=-1&&r.right<=measure.viewport+1),'Horizontal fit at '+width+': '+JSON.stringify(measure));
 }
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
});
