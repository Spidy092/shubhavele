import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {portableHTML} from '../studio-source/album/portable.mjs';

// Native ordinary edits only; a prior completion message is a simulated UI fact.
// No submit, download, approval, storage, real records, or media.
const completion='Review saved. Return the downloaded JSON file to your photographer. Nothing is sent automatically.';
const edited='Review edited after the previous download. Download another copy before returning it. Nothing is sent automatically.';
test('native offline review edits supersede prior completion feedback without changing other fields',async t=>{
 const proof={id:'fictional-proof',number:1,source:'sample',snapshot:{title:'Fictional album',spreads:[{id:'first',title:'First spread'},{id:'second',title:'Second spread'}]}};
 const css=await readFile(new URL('../studio-source/album/style.css',import.meta.url),'utf8');
 const html=portableHTML(proof,()=>'<p>Fictional blank spread</p>',css);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM||process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 let context;t.after(async()=>{try{await context?.close()}finally{await browser.close()}});
 context=await browser.newContext({offline:true,viewport:{width:390,height:900},acceptDownloads:false});
 const outbound=[],errors=[],downloads=[];
 await context.route('**/*',route=>{outbound.push(route.request().url());return route.abort()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
 await page.setContent(html);
 const rows=page.locator('[data-page]'),output=page.locator('output'),reviewer=page.locator('#reviewer');assert.equal(await rows.count(),2);
 const decisions=[rows.nth(0).getByRole('combobox'),rows.nth(1).getByRole('combobox')];
 const notes=[rows.nth(0).getByRole('textbox',{name:'Spread notes (required for requested changes)'}),rows.nth(1).getByRole('textbox',{name:'Spread notes (required for requested changes)'})];
 await decisions[0].waitFor({state:'visible'});await reviewer.fill('Fictional initial reviewer');
 await decisions[0].selectOption('approved');await decisions[1].selectOption('changes');
 await notes[0].fill('Fictional note one');await notes[1].fill('Fictional note two');
 await page.evaluate(()=>{window.fixtureSubmissions=0;document.querySelector('form').addEventListener('submit',e=>{window.fixtureSubmissions++;e.preventDefault();e.stopImmediatePropagation()},true)});
 const prime=message=>page.evaluate(value=>{
  window.fixtureStatusObserver?.disconnect();const status=document.querySelector('output');status.textContent=value;
  window.fixtureStatusChanges=0;window.fixtureStatusObserver=new MutationObserver(records=>{window.fixtureStatusChanges+=records.length});
  window.fixtureStatusObserver.observe(status,{childList:true,characterData:true,subtree:true});
 },message);
 const values=()=>Promise.all([reviewer.inputValue(),...decisions.map(n=>n.inputValue()),...notes.map(n=>n.inputValue())]);
 const required=()=>Promise.all(notes.map(n=>n.getAttribute('aria-required')));
 const changes=()=>page.evaluate(()=>window.fixtureStatusChanges);
 await prime(completion);await reviewer.fill('Fictional corrected reviewer');
 assert.equal(await output.textContent(),edited);assert.equal(await changes(),1);
 assert.deepEqual(await values(),['Fictional corrected reviewer','approved','changes','Fictional note one','Fictional note two']);
 // A second native edit while the edited message is already visible must not rewrite it.
 await notes[0].fill('Fictional corrected note one');assert.equal(await output.textContent(),edited);assert.equal(await changes(),1);
 await prime(completion);await notes[1].fill('Fictional corrected note two');assert.equal(await output.textContent(),edited);assert.equal(await changes(),1);
 await prime(completion);await decisions[0].selectOption('changes');assert.equal(await output.textContent(),edited);assert.equal(await changes(),1);
 assert.deepEqual(await required(),['true','true']);
 assert.deepEqual(await values(),['Fictional corrected reviewer','changes','changes','Fictional corrected note one','Fictional corrected note two']);
 assert.deepEqual(await Promise.all(notes.map(n=>n.evaluate(el=>el.required))),[false,false]);
 for(const [status,name] of [['','Fictional reviewer after blank'],['Please give a decision on each spread and a note for requested changes.','Fictional reviewer after error']]){
  await prime(status);await reviewer.fill(name);assert.equal(await output.textContent(),status);assert.equal(await changes(),0);
 }
 assert.equal(await page.evaluate(()=>window.fixtureSubmissions),0);
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
});
