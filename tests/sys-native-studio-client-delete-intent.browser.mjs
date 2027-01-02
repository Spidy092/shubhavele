import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Exact ordinary local client confirmation and directory renderer callbacks.
// Real Chromium keyboard/focus, synthetic deferred responses and inert rows.
// No actual deletion, storage, contacts, API, authorization or project removal.
const app=readFileSync(new URL('../studio-source/web/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../studio-source/web/app.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style/i);
const take=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a,start);return app.slice(a,b)};
const state=app.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=app.match(/^const formField=.*;$/m)?.[0];
const reset=take('async function draw(){','if(typeof cleanup').slice('async function draw(){'.length);
assert.ok(state&&field);
const pieces=[
 take('const e=x=>','\nconst lines='),
 take('const lines=','\ndocument.querySelectorAll'),
 take('const labels=','\nfunction announce'),
 take('const stageOf=','\n// Keep'),
 state,field,
 take("dialog.addEventListener('close',()=>{","\nfunction getDialog"),
 take('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm'),
 take('function deleteRecord(kind,item){','\nfunction briefDesk'),
 take('const projectFilters=','\nconst loaders=')
].join('\n');
const prelude=`const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
 let rows=['A','B','C'].map(letter=>({id:'fictional-'+letter.toLowerCase(),name:'Fictional client '+letter,email:'',phone:'',note:''}));
 const notes=[],draws=[],calls=[],pending=[];
 const clients=()=>structuredClone(rows),projects=()=>[];
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const projectForm=()=>{throw Error('Project form forbidden in inert fixture');};
 const removeProject=()=>{throw Error('Project deletion forbidden in inert fixture');};
 const removeClient=id=>new Promise((resolve,reject)=>{calls.push(id);pending.push({settled:false,resolve(){rows=rows.filter(row=>row.id!==id);resolve();},reject});});
 const clientForm=()=>getDialog('Other fictional task',formField('Unrelated working note','other','','',true),'OK',()=>{});
 function draw(){${reset}draws.push(route);
  if(route==='clients')records('clients');
  else if(route==='album')main.innerHTML='<section><h1>Fictional Album worktable</h1><label>Fictional local working note<textarea id="working-note"></textarea></label></section>';
  else throw Error('Unexpected synthetic route');
 };
 `;
const suffix=`route='clients';draw();window.fixture={
 navigate(routeName){route=routeName;draw();},
 operationCount:()=>pending.length,
 async settle(index,ok){const result=pending[index];if(!result||result.settled)throw Error('No pending fictional result');result.settled=true;if(ok)result.resolve();else result.reject(Error('Fictional current confirmation failed.'));await Promise.resolve();await Promise.resolve();},
 evidence:()=>({rows:structuredClone(rows),calls:[...calls],notes:[...notes],draws:[...draws],pendingClient:clientQueuePending})
 };`;
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="sk-column"><main id="studio-main" tabindex="-1" class="sk-main" aria-label="Photo Studio workspace"></main></div><dialog id="sk-dialog" class="sk-dialog" aria-labelledby="sk-dialog-title"></dialog><div id="sk-notice" class="sk-notice" role="status" aria-live="polite"></div></body></html>';
async function fixture(browser,width){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html);
 await page.evaluate(body=>new Function(body)(),prelude+'\n'+pieces+'\n'+suffix);
 return {page,context,requests,errors};
}
const card=(page,letter)=>page.locator('.sk-record').filter({has:page.getByRole('heading',{name:'Fictional client '+letter,exact:true})});
const modal=page=>page.locator('dialog[open]');
const working=page=>modal(page).getByLabel('Unrelated working note',{exact:true});
const evidence=page=>page.evaluate(()=>window.fixture.evidence());
async function keyClick(page,button){await button.focus();assert.equal(await button.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');}
async function openConfirm(page,letter){
 await keyClick(page,card(page,letter).getByRole('button',{name:'Delete',exact:true}));
 await modal(page).getByRole('heading',{name:'Delete client?',exact:true}).waitFor();
 assert.match(await modal(page).textContent(),new RegExp('Fictional client '+letter));
 assert.match(await modal(page).textContent(),/A client linked to a project must be unlinked first/);
}
async function confirm(page){await keyClick(page,modal(page).getByRole('button',{name:'Delete client',exact:true}));}
async function closed(page){await modal(page).waitFor({state:'hidden'});await page.locator('#sk-dialog form').waitFor({state:'detached'});}
async function cancel(page){await keyClick(page,modal(page).getByRole('button',{name:'Cancel',exact:true}));await closed(page);}
const waitOperation=(page,n)=>page.waitForFunction(n=>window.fixture.operationCount()===n,n);
const settle=(page,index,ok)=>page.evaluate(({index,ok})=>window.fixture.settle(index,ok),{index,ok});
for(const width of [320,1440])test('native client-only confirmation preserves newer modal and worktable at '+width+'px',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const {page,context,requests,errors}=await fixture(browser,width);
  try{
   await openConfirm(page,'A');assert.deepEqual((await evidence(page)).calls,[]);
   await confirm(page);await waitOperation(page,1);
   assert.equal(await modal(page).getByRole('button',{name:'Delete client',exact:true}).isDisabled(),true);
   await cancel(page);
   await keyClick(page,card(page,'B').getByRole('button',{name:'Edit',exact:true}));await working(page).fill('Current fictional unsaved note');await working(page).focus();await working(page).evaluate(el=>el.setSelectionRange(2,8));
   const newer=await modal(page).locator('form').elementHandle();await settle(page,0,true);
   assert.equal(await newer.evaluate(el=>el.isConnected),true);assert.equal(await working(page).inputValue(),'Current fictional unsaved note');
   assert.deepEqual(await working(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,8]);
   assert.equal(await modal(page).locator('.sk-error').textContent(),'');assert.equal(await card(page,'A').count(),1);
   let seen=await evidence(page);assert.deepEqual(seen.calls,['fictional-a']);assert.deepEqual(seen.draws,['clients']);assert.deepEqual(seen.notes,[]);assert.equal(seen.pendingClient,true);
   await page.keyboard.press('Escape');await closed(page);await card(page,'A').waitFor({state:'detached'});
   seen=await evidence(page);assert.deepEqual(seen.draws,['clients','clients']);assert.equal(seen.pendingClient,false);
   // A synthetic older explicit confirmed client response cannot remount the
   // unrelated current worktable or replace its typing/caret.
   await openConfirm(page,'B');await confirm(page);await waitOperation(page,2);await cancel(page);
   await page.evaluate(()=>window.fixture.navigate('album'));
   const album=page.locator('#working-note');await album.fill('Unsaved unrelated fictional album note');await album.focus();await album.evaluate(el=>el.setSelectionRange(3,10));
   const worktable=await album.elementHandle();await settle(page,1,true);
   assert.equal(await worktable.evaluate(el=>el.isConnected),true);assert.equal(await album.inputValue(),'Unsaved unrelated fictional album note');
   assert.deepEqual(await album.evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,3,10]);
   seen=await evidence(page);assert.deepEqual(seen.draws,['clients','clients','album']);assert.deepEqual(seen.notes,[]);assert.deepEqual(seen.calls,['fictional-a','fictional-b']);
   // Explicit Cancel before confirmation must not invoke the fake operation.
   await page.evaluate(()=>window.fixture.navigate('clients'));await openConfirm(page,'C');await cancel(page);
   assert.deepEqual((await evidence(page)).calls,['fictional-a','fictional-b']);
   // Existing current failure remains in original modal; only deliberate
   // confirmation retry yields another fake response.
   await openConfirm(page,'C');const current=await modal(page).locator('form').elementHandle();
   await confirm(page);await waitOperation(page,3);await settle(page,2,false);
   await modal(page).getByRole('alert').filter({hasText:'Fictional current confirmation failed.'}).waitFor();
   assert.equal(await current.evaluate(el=>el.isConnected),true);assert.equal(await modal(page).getByRole('button',{name:'Delete client'}).isEnabled(),true);
   assert.deepEqual((await evidence(page)).calls,['fictional-a','fictional-b','fictional-c']);
   await confirm(page);await waitOperation(page,4);await settle(page,3,true);await closed(page);await card(page,'C').waitFor({state:'detached'});
   seen=await evidence(page);assert.deepEqual(seen.calls,['fictional-a','fictional-b','fictional-c','fictional-c']);
   assert.deepEqual(seen.draws,['clients','clients','album','clients','clients']);assert.deepEqual(seen.notes,['Deleted client.']);assert.deepEqual(seen.rows,[]);
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }finally{await context.close();}
 }finally{await browser.close();}
});
