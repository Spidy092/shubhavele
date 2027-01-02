import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Ordinary local UI extracts only. Real Chromium DOM/keyboard/dialog, fictional
// rows, cover reads and explicit deferred saves. No app/worker, storage, APIs or media.
const app=readFileSync(new URL('../studio-source/web/app.js',import.meta.url),'utf8');
const store=readFileSync(new URL('../studio-source/web/store.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../studio-source/web/app.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style/i);
const take=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a,start);return app.slice(a,b);};
const state=app.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=app.match(/^const formField=.*;$/m)?.[0];
const root=store.match(/^const ROOT='([^']+)';$/m)?.[1];
assert.ok(state&&field&&root);
assert.match(store,/export const CLIENTS_STORAGE_KEY=ROOT\+'clients';/);
const pieces=[
 take('const e=x=>','\nconst lines='),
 take('const lines=','\ndocument.querySelectorAll'),
 take('const labels=','\nfunction announce'),
 take('const stageOf=','\n// Keep'),
 state,field,
 take("dialog.addEventListener('close',()=>{","\nfunction getDialog"),
 take('function getDialog(title,fields,saveLabel,handle,danger=false){','\nfunction clientForm'),
 take('const projectFilters=','\nconst loaders='),
 take("window.addEventListener('storage',ev=>{","\ntry{await init();draw()}")
].join('\n');
const prelude=`const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
 const stages=['Planning','Gallery selection','Album design','Ready for delivery','Delivered'];
 const projectRows=[
  {id:'fictional-a',title:'Fictional wedding A',clientId:'fictional-client-a',venue:'Fictional garden A',stage:'Planning'},
  {id:'fictional-b',title:'Fictional wedding B',clientId:'fictional-client-b',venue:'Fictional garden B',stage:'Planning'}
 ];
 let clientRows=[{id:'fictional-client-a',name:'Old fictional client'},{id:'fictional-client-b',name:'Other fictional client'}];
 const projects=()=>projectRows,clients=()=>clientRows,tabProject='fictional-a';
 const pending=[],reads=[],writes=[],notes=[],saves=[],choices=[];
 const makeContext=p=>({listPhotos:()=>new Promise((resolve,reject)=>{reads.push(p.id);pending.push({id:p.id,resolve,reject});})});
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const fresh=()=> 'fictional-new';
 const fail=(...args)=>{writes.push(args);throw Error('No operation allowed in inert fixture');};
 const updateProject=(next,expected)=>new Promise((resolve,reject)=>{
  const snapshot=structuredClone(next),original=structuredClone(expected);
  writes.push({id:next.id,title:next.title,expected:expected.title});
  saves.push({id:next.id,resolve(){const at=projectRows.findIndex(p=>p.id===snapshot.id);if(at<0||projectRows[at].title!==original.title)throw Error('Unexpected fictional preimage');projectRows[at]=snapshot;resolve();},reject});
 });
 const createProject=fail,clientForm=fail,deleteRecord=fail,draw=fail;
 const choose=id=>{choices.push(id);sequence++;};
 const PROJECTS_STORAGE_KEY=key+'projects',CLIENTS_STORAGE_KEY=key+'clients';`;
const suffix=`route='projects';records('projects');
 window.fixture={
  rename(name){clientRows=clientRows.map(c=>c.id==='fictional-client-a'?{...c,name}:c);window.dispatchEvent(new StorageEvent('storage',{key:CLIENTS_STORAGE_KEY}));},
  resolve(id){const next=pending.find(x=>x.id===id&&!x.done);if(!next)throw Error('No fictional pending result for '+id);next.done=true;next.resolve([]);},
  pendingCount:()=>pending.filter(x=>!x.done).length,
  saveCount:()=>saves.length,
  settle(index,ok){const save=saves[index];if(!save||save.done)throw Error('No fictional pending save');save.done=true;if(ok)save.resolve();else save.reject(Error('Fictional current save failed.'));},
  evidence:()=>({reads:[...reads],writes:[...writes],notes:[...notes],choices:[...choices]})
 };`;
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="sk-column"><main id="studio-main" tabindex="-1" class="sk-main" aria-label="Photo Studio workspace"></main></div><dialog id="sk-dialog" class="sk-dialog" aria-labelledby="sk-dialog-title"></dialog><div id="sk-notice" class="sk-notice" role="status" aria-live="polite"></div></body></html>';
async function fixture(browser,width){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html);
 await page.evaluate(({key,body})=>new Function('key',body)(key),{key:root,body:prelude+'\n'+pieces+'\n'+suffix});
 return {page,context,requests,errors};
}
const active=locator=>locator.evaluate(el=>el===document.activeElement);
const card=(page,letter)=>page.locator('.sk-record').filter({has:page.getByRole('heading',{name:'Fictional wedding '+letter,exact:true})});
const rename=(page,name)=>page.evaluate(name=>window.fixture.rename(name),name);
const resolve=(page,id)=>page.evaluate(id=>window.fixture.resolve(id),id);
const waitPending=(page,n)=>page.waitForFunction(n=>window.fixture.pendingCount()===n,n);
const evidence=page=>page.evaluate(()=>window.fixture.evidence());
const plainDialog=page=>page.locator('dialog[open]');
const titleInput=page=>plainDialog(page).getByLabel('Project title',{exact:true});
async function keyOpen(button,page){await button.focus();await page.keyboard.press('Enter');}
const waitSave=(page,n)=>page.waitForFunction(n=>window.fixture.saveCount()===n,n);
const settle=(page,index,ok)=>page.evaluate(({index,ok})=>window.fixture.settle(index,ok),{index,ok});
async function openEdit(page,letter,id){
 await keyOpen(card(page,letter).getByRole('button',{name:'Edit',exact:true}),page);
 await waitPending(page,1);await resolve(page,id);await titleInput(page).waitFor();
}
async function submit(page){
 await keyOpen(plainDialog(page).getByRole('button',{name:'Save project',exact:true}),page);
}
test('native modal and caret survive delayed older explicit project Save, while normal failure and retry remain usable',{timeout:120000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,1440]){
   const {page,context,requests,errors}=await fixture(browser,width);
   try{
    await openEdit(page,'A','fictional-a');
    await titleInput(page).fill('Fictional saved A');await submit(page);await waitSave(page,1);
    const saveButton=plainDialog(page).getByRole('button',{name:'Save project',exact:true});
    assert.equal(await saveButton.isDisabled(),true);
    await keyOpen(plainDialog(page).getByRole('button',{name:'Cancel',exact:true}),page);
    await plainDialog(page).waitFor({state:'hidden'});
    await openEdit(page,'B','fictional-b');
    await titleInput(page).fill('Unsaved newer fictional B');await titleInput(page).evaluate(el=>el.setSelectionRange(2,8));
    const newer=await plainDialog(page).locator('form').elementHandle();
    await settle(page,0,true);
    await page.evaluate(async()=>{await Promise.resolve();await Promise.resolve();});
    assert.equal(await newer.evaluate(el=>el.isConnected),true);
    assert.equal(await titleInput(page).inputValue(),'Unsaved newer fictional B');
    assert.deepEqual(await titleInput(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,8]);
    assert.equal(await plainDialog(page).locator('.sk-error').textContent(),'');
    assert.equal(await page.getByRole('heading',{name:'Fictional wedding A',exact:true}).count(),1,'queue refresh is deferred until current dialog closes');
    assert.deepEqual((await evidence(page)).choices,[]);assert.deepEqual((await evidence(page)).notes,[]);
    assert.deepEqual((await evidence(page)).writes,[{id:'fictional-a',title:'Fictional saved A',expected:'Fictional wedding A'}]);
    await page.keyboard.press('Escape');await plainDialog(page).waitFor({state:'hidden'});
    await page.getByRole('heading',{name:'Fictional saved A',exact:true}).waitFor();
    assert.equal(await active(card(page,'B').getByRole('button',{name:'Edit',exact:true})),true);
    // A still-current failed explicit save must keep the original modal and
    // typed form, and a deliberate subsequent Save remains the sole retry.
    const updatedA=page.locator('.sk-record').filter({has:page.getByRole('heading',{name:'Fictional saved A',exact:true})});
    await keyOpen(updatedA.getByRole('button',{name:'Edit',exact:true}),page);await waitPending(page,1);
    await resolve(page,'fictional-a');await titleInput(page).waitFor();
    await titleInput(page).fill('Fictional corrected A');await submit(page);await waitSave(page,2);await settle(page,1,false);
    await page.waitForFunction(()=>document.querySelector('dialog[open] .sk-error')?.textContent==='Fictional current save failed.');
    assert.equal(await titleInput(page).inputValue(),'Fictional corrected A');assert.equal(await saveButton.isEnabled(),true);
    assert.equal((await evidence(page)).writes.length,2);
    await submit(page);await waitSave(page,3);await settle(page,2,true);await plainDialog(page).waitFor({state:'hidden'});
    const final=await evidence(page);assert.deepEqual(final.choices,['fictional-a']);assert.deepEqual(final.notes,['Project updated.']);
    assert.deepEqual(final.writes,[
      {id:'fictional-a',title:'Fictional saved A',expected:'Fictional wedding A'},
      {id:'fictional-a',title:'Fictional corrected A',expected:'Fictional saved A'},
      {id:'fictional-a',title:'Fictional corrected A',expected:'Fictional saved A'}
    ]);
    assert.deepEqual(final.reads,['fictional-a','fictional-b','fictional-a']);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
});
