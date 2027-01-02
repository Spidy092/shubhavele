import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Native Chromium local client form, using exact ordinary renderer callbacks
// and client mutation with synthetic in-memory rows. No real store, API,
// application server, identity, contacts, media or project data.
const app=readFileSync(new URL('../studio-source/web/app.js',import.meta.url),'utf8');
const store=readFileSync(new URL('../studio-source/web/store.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../studio-source/web/app.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style/i);
const take=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)};
const state=app.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=app.match(/^const formField=.*;$/m)?.[0];
assert.ok(state&&field);
const pieces=[
 take(app,'const e=x=>','\nconst lines='),
 take(app,'const lines=','\ndocument.querySelectorAll'),
 take(app,'const labels=','\nfunction announce'),
 take(app,'const stageOf=','\n// Keep'),
 state,field,
 take(app,"dialog.addEventListener('close',()=>{","\nfunction getDialog"),
 take(app,'function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm'),
 take(app,'function clientForm(c){','\nfunction deleteRecord'),
 take(app,'const projectFilters=','\nconst loaders='),
 take(store,'export function updateClient','\nexport function removeClient').replace('export ','')
].join('\n');
const prelude=`const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
 let rows=[{id:'fictional-a',name:'Fictional client A',email:'',phone:'',note:'Original fictional note'},{id:'fictional-b',name:'Fictional client B',email:'',phone:'',note:'Fictional B note'}];
 const writes=[],notes=[];let attempts=0,next=0;
 const clients=()=>structuredClone(rows),projects=()=>[],fresh=()=> 'fictional-new-'+(++next);
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const directoryWrite=fn=>Promise.resolve().then(()=>{attempts++;return fn()});
 const write=(key,values)=>{if(key!=='clients')throw Error('Unexpected fictional write');rows=structuredClone(values);writes.push(structuredClone(values));};
 const fail=()=>{throw Error('Unrelated operation forbidden in inert fixture');};
 const projectForm=fail,deleteRecord=fail;
 const draw=()=>{sequence++;route='clients';records('clients')};`;
const suffix=`draw();window.fixture={
 changeNote(id,note){rows=rows.map(row=>row.id===id?{...row,note}:row);},
 remove(id){rows=rows.filter(row=>row.id!==id);},
 evidence:()=>({rows:structuredClone(rows),writes:structuredClone(writes),notes:[...notes],attempts})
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
// The wrapping label also contains the textarea's default text. Identify the
// actual native textbox by field name and verify its native label relationship.
const noteField=page=>modal(page).locator('textarea[name="note"]');
async function verifyNoteLabel(page){
 await noteField(page).waitFor();
 assert.equal(await noteField(page).count(),1);
 assert.deepEqual(await noteField(page).evaluate(el=>({nativeTextarea:el instanceof HTMLTextAreaElement,labels:Array.from(el.labels||[]).map(label=>({controlMatches:label.control===el,text:Array.from(label.childNodes).filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent).join('').trim()}))})),{nativeTextarea:true,labels:[{controlMatches:true,text:'Studio note (optional)'}]});
}
const error=page=>modal(page).getByRole('alert');
const evidence=page=>page.evaluate(()=>window.fixture.evidence());
async function keyClick(page,button){await button.focus();assert.equal(await button.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');}
async function openEdit(page,name){await keyClick(page,card(page,name).getByRole('button',{name:'Edit',exact:true}));await nameField(page).waitFor();await verifyNoteLabel(page);}
async function submit(page,label='Save client'){await keyClick(page,modal(page).getByRole('button',{name:label,exact:true}));}
async function close(page){await page.keyboard.press('Escape');await modal(page).waitFor({state:'hidden'});await page.locator('#sk-dialog form').waitFor({state:'detached'});}
for(const width of [320,1440])test('native Studio client edit conflict, deleted-row recovery and ordinary create at '+width+'px',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const {page,context,requests,errors}=await fixture(browser,width);
  try{
   await openEdit(page,'Fictional client A');
   assert.equal(await noteField(page).inputValue(),'Original fictional note');
   await nameField(page).fill('Typed fictional rename');
   await page.evaluate(()=>window.fixture.changeNote('fictional-a','Newer fictional note'));
   await submit(page);
   await error(page).filter({hasText:/changed in another tab.*not saved.*reopen Edit client/}).waitFor();
   assert.equal(await nameField(page).inputValue(),'Typed fictional rename');
   assert.equal(await noteField(page).inputValue(),'Original fictional note');
   assert.equal(await modal(page).getByRole('button',{name:'Save client'}).isEnabled(),true);
   let observed=await evidence(page);
   assert.equal(observed.attempts,1);assert.deepEqual(observed.writes,[]);
   assert.equal(observed.rows[0].note,'Newer fictional note');assert.equal(observed.rows[0].name,'Fictional client A');
   assert.deepEqual(observed.notes,[]);
   await close(page);
   // The stale rendered card still names A, but opening must read current values.
   await openEdit(page,'Fictional client A');
   assert.equal(await noteField(page).inputValue(),'Newer fictional note');
   await nameField(page).fill('Recovered fictional A');await submit(page);await modal(page).waitFor({state:'hidden'});
   await page.locator('#sk-dialog form').waitFor({state:'detached'});
   await card(page,'Recovered fictional A').waitFor();
   observed=await evidence(page);assert.equal(observed.attempts,2);assert.equal(observed.writes.length,1);
   assert.equal(observed.rows[0].id,'fictional-a');assert.equal(observed.rows[0].note,'Newer fictional note');
   await openEdit(page,'Fictional client B');await nameField(page).fill('Unsaved fictional B');await noteField(page).fill('Unsaved fictional note');
   await page.evaluate(()=>window.fixture.remove('fictional-b'));await submit(page);
   await error(page).filter({hasText:/no longer available.*not saved/}).waitFor();
   assert.equal(await nameField(page).inputValue(),'Unsaved fictional B');assert.equal(await noteField(page).inputValue(),'Unsaved fictional note');
   assert.equal(await modal(page).getByRole('button',{name:'Save client'}).isEnabled(),true);
   observed=await evidence(page);assert.equal(observed.attempts,3);assert.equal(observed.writes.length,1);assert.deepEqual(observed.rows.map(x=>x.id),['fictional-a']);
   await close(page);
   // Already deleted stale card must not open an editable dialogue either.
   await keyClick(page,card(page,'Fictional client B').getByRole('button',{name:'Edit',exact:true}));
   assert.equal(await modal(page).count(),0);await card(page,'Fictional client B').waitFor({state:'detached'});
   assert.equal(await page.locator('#sk-notice').textContent(),'This client is no longer available.');
   // Existing explicit new-client action still uses a new stable ID and succeeds.
   await keyClick(page,page.getByRole('button',{name:'New client',exact:true}));
   await nameField(page).fill('Fictional new client');await verifyNoteLabel(page);await noteField(page).fill('Fictional new note');
   await submit(page,'Create client');await modal(page).waitFor({state:'hidden'});await card(page,'Fictional new client').waitFor();
   observed=await evidence(page);
   assert.equal(observed.attempts,4);assert.equal(observed.writes.length,2);
   assert.deepEqual(observed.rows,[{id:'fictional-a',name:'Recovered fictional A',email:'',phone:'',note:'Newer fictional note'},{name:'Fictional new client',email:'',phone:'',note:'Fictional new note',id:'fictional-new-1'}]);
   assert.deepEqual(observed.notes,['Client updated.','This client is no longer available.','Client created in this browser.']);
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }finally{await context.close();}
 }finally{await browser.close();}
});
