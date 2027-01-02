import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Exact ordinary local Studio modal and Clients renderer callbacks, real
// Chromium keyboard/focus, fictional deferred saves and a synthetic worktable.
// No actual storage, route/navigation request, app server, API, data or media.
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
 take('function clientForm(c){','\nfunction deleteRecord'),
 take('const projectFilters=','\nconst loaders=')
].join('\n');
const prelude=`const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
 let rows=[{id:'fictional-a',name:'Fictional client A',email:'',phone:'',note:'Fictional note A'},{id:'fictional-b',name:'Fictional client B',email:'',phone:'',note:'Fictional note B'}];
 const notes=[],writes=[],pending=[],draws=[];let next=0;
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const clients=()=>structuredClone(rows),projects=()=>[],fresh=()=> 'fictional-new-'+(++next);
 const fail=()=>{throw Error('Unrelated operation forbidden in inert fixture');};
 const deleteRecord=fail,projectForm=fail;
 const updateClient=(next,expected)=>new Promise((resolve,reject)=>{
  const snapshot=structuredClone(next);
  writes.push({data:snapshot,expected:expected===undefined?null:structuredClone(expected)});
  pending.push({settled:false,resolve(){const i=rows.findIndex(row=>row.id===snapshot.id);if(i<0)rows.push(snapshot);else rows[i]=snapshot;resolve();},reject});
 });
 function draw(){${reset}draws.push(route);
  if(route==='clients')records('clients');
  else if(route==='album')main.innerHTML='<section><h1>Fictional Album worktable</h1><label>Fictional local working note<textarea id="working-note"></textarea></label></section>';
  else throw Error('Unexpected synthetic route');
 };
 `;
const suffix=`route='clients';draw();window.fixture={
 navigate(routeName){route=routeName;draw();},
 saveCount:()=>pending.length,
 async settle(index,ok){const save=pending[index];if(!save||save.settled)throw Error('No pending fictional save');save.settled=true;if(ok)save.resolve();else save.reject(Error('Fictional current Save failed.'));await Promise.resolve();await Promise.resolve();},
 evidence:()=>({rows:structuredClone(rows),writes:structuredClone(writes),notes:[...notes],draws:[...draws],pendingClient:clientQueuePending})
 };`;
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="sk-column"><main id="studio-main" tabindex="-1" class="sk-main" aria-label="Photo Studio workspace"></main></div><dialog id="sk-dialog" class="sk-dialog" aria-labelledby="sk-dialog-title"></dialog><div id="sk-notice" class="sk-notice" role="status" aria-live="polite"></div></body></html>';
async function fixture(browser,width){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.setContent(html);await page.evaluate(body=>new Function(body)(),prelude+'\n'+pieces+'\n'+suffix);
 return {page,context,requests,errors};
}
const card=(page,name)=>page.locator('.sk-record').filter({has:page.getByRole('heading',{name,exact:true})});
const modal=page=>page.locator('dialog[open]');
const nameField=page=>modal(page).getByLabel('Client name',{exact:true});
const noteField=page=>modal(page).locator('textarea[name="note"]');
const evidence=page=>page.evaluate(()=>window.fixture.evidence());
async function keyClick(page,button){await button.focus();assert.equal(await button.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');}
async function openEdit(page,name){await keyClick(page,card(page,name).getByRole('button',{name:'Edit',exact:true}));await nameField(page).waitFor();}
async function submit(page,label='Save client'){await keyClick(page,modal(page).getByRole('button',{name:label,exact:true}));}
async function closed(page){await modal(page).waitFor({state:'hidden'});await page.locator('#sk-dialog form').waitFor({state:'detached'});}
async function cancel(page){await keyClick(page,modal(page).getByRole('button',{name:'Cancel',exact:true}));await closed(page);}
const waitSave=(page,n)=>page.waitForFunction(n=>window.fixture.saveCount()===n,n);
const settle=(page,index,ok)=>page.evaluate(({index,ok})=>window.fixture.settle(index,ok),{index,ok});
for(const width of [320,1440])test('native older client Save preserves newer modal, worktable and ordinary current Save at '+width+'px',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const {page,context,requests,errors}=await fixture(browser,width);
  try{
   await openEdit(page,'Fictional client A');await nameField(page).fill('Saved fictional A');await submit(page);await waitSave(page,1);
   assert.equal(await modal(page).getByRole('button',{name:'Save client',exact:true}).isDisabled(),true);
   await cancel(page);
   await openEdit(page,'Fictional client B');await nameField(page).fill('Unsaved fictional B');await noteField(page).fill('Typed fictional B note');
   await nameField(page).focus();await nameField(page).evaluate(el=>el.setSelectionRange(2,8));
   const newer=await modal(page).locator('form').elementHandle();
   await settle(page,0,true);
   assert.equal(await newer.evaluate(el=>el.isConnected),true);
   assert.equal(await nameField(page).inputValue(),'Unsaved fictional B');assert.equal(await noteField(page).inputValue(),'Typed fictional B note');
   assert.deepEqual(await nameField(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,8]);
   assert.equal(await modal(page).locator('.sk-error').textContent(),'');
   assert.equal(await card(page,'Fictional client A').count(),1);
   let seen=await evidence(page);assert.deepEqual(seen.draws,['clients']);assert.deepEqual(seen.notes,[]);
   assert.equal(seen.pendingClient,true);assert.equal(seen.rows[0].name,'Saved fictional A');assert.equal(seen.writes.length,1);
   await page.keyboard.press('Escape');await closed(page);await card(page,'Saved fictional A').waitFor();
   seen=await evidence(page);assert.deepEqual(seen.draws,['clients','clients']);assert.equal(seen.pendingClient,false);
   // A committed older Save cannot redraw a different mounted worktable. The
   // synthetic unsaved note and its caret represent unrelated working state.
   await openEdit(page,'Saved fictional A');await nameField(page).fill('Saved fictional A again');await submit(page);await waitSave(page,2);await cancel(page);
   await page.evaluate(()=>window.fixture.navigate('album'));
   const working=page.locator('#working-note');await working.fill('Unrelated unsaved fictional worktable note');await working.focus();await working.evaluate(el=>el.setSelectionRange(3,10));
   const worktable=await working.elementHandle();
   await settle(page,1,true);
   assert.equal(await worktable.evaluate(el=>el.isConnected),true);assert.equal(await working.inputValue(),'Unrelated unsaved fictional worktable note');
   assert.deepEqual(await working.evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,3,10]);
   seen=await evidence(page);assert.deepEqual(seen.draws,['clients','clients','album']);assert.deepEqual(seen.notes,[]);assert.equal(seen.writes.length,2);
   assert.equal(seen.rows[0].name,'Saved fictional A again');
   // Current ordinary form failure and explicit retry still work, no automatic
   // retry or stale success notification. Do not repeat record-conflict tests.
   await page.evaluate(()=>window.fixture.navigate('clients'));await openEdit(page,'Saved fictional A again');
   await nameField(page).fill('Recovered fictional A');await submit(page);await waitSave(page,3);await settle(page,2,false);
   await modal(page).getByRole('alert').filter({hasText:'Fictional current Save failed.'}).waitFor();
   assert.equal(await nameField(page).inputValue(),'Recovered fictional A');assert.equal(await modal(page).getByRole('button',{name:'Save client'}).isEnabled(),true);
   assert.equal((await evidence(page)).writes.length,3);
   await submit(page);await waitSave(page,4);await settle(page,3,true);await closed(page);await card(page,'Recovered fictional A').waitFor();
   seen=await evidence(page);assert.deepEqual(seen.draws,['clients','clients','album','clients','clients']);
   assert.deepEqual(seen.notes,['Client updated.']);assert.equal(seen.writes.length,4);
   assert.deepEqual(seen.writes.map(w=>[w.data.id,w.data.name,w.expected?.name]),[
    ['fictional-a','Saved fictional A','Fictional client A'],
    ['fictional-a','Saved fictional A again','Saved fictional A'],
    ['fictional-a','Recovered fictional A','Saved fictional A again'],
    ['fictional-a','Recovered fictional A','Saved fictional A again']
   ]);
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }finally{await context.close();}
 }finally{await browser.close();}
});
