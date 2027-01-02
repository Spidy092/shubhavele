import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Ordinary local UI extracts only. Real Chromium DOM/keyboard/dialog, fictional
// rows and deferred cover results. No app/worker, storage, APIs, media or writes.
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
 const pending=[],reads=[],writes=[],notes=[];
 const makeContext=p=>({listPhotos:()=>new Promise((resolve,reject)=>{reads.push(p.id);pending.push({id:p.id,resolve,reject});})});
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const fresh=()=> 'fictional-new';
 const fail=(...args)=>{writes.push(args);throw Error('No operation allowed in inert fixture');};
 const updateProject=fail,createProject=fail,choose=fail,clientForm=fail,deleteRecord=fail,draw=fail;
 const PROJECTS_STORAGE_KEY=key+'projects',CLIENTS_STORAGE_KEY=key+'clients';`;
const suffix=`route='projects';records('projects');
 window.fixture={
  rename(name){clientRows=clientRows.map(c=>c.id==='fictional-client-a'?{...c,name}:c);window.dispatchEvent(new StorageEvent('storage',{key:CLIENTS_STORAGE_KEY}));},
  resolve(id){const next=pending.find(x=>x.id===id&&!x.done);if(!next)throw Error('No fictional pending result for '+id);next.done=true;next.resolve([]);},
  pendingCount:()=>pending.filter(x=>!x.done).length,
  evidence:()=>({reads:[...reads],writes:[...writes],notes:[...notes]})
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
test('native project queue keyboard/caret and dialog continuity after linked-client notifications',{timeout:120000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,1440]){
   const {page,context,requests,errors}=await fixture(browser,width);
   try{
    const query=page.getByRole('searchbox',{name:'Search projects'}),stage=page.getByRole('combobox',{name:'Filter by stage'});
    await query.fill('old fictional');await query.focus();await query.evaluate(el=>el.setSelectionRange(2,5));
    assert.equal(await card(page,'A').count(),1);await rename(page,'New fictional client');
    assert.equal(await card(page,'A').count(),0);assert.equal(await query.inputValue(),'old fictional');
    assert.deepEqual(await query.evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,5]);
    await page.keyboard.press('Tab');assert.equal(await active(stage),true);
    await query.fill('Fictional wedding A');await query.focus();
    await page.keyboard.press('Tab');await page.keyboard.press('Tab');await page.keyboard.press('Tab');
    const open=card(page,'A').getByRole('button',{name:'Open project',exact:true});assert.equal(await active(open),true);
    const old=await open.elementHandle();await rename(page,'Second fictional client label');
    assert.equal(await old.evaluate(el=>el.isConnected),false);assert.equal(await active(open),true);
    await page.keyboard.press('Tab');const edit=card(page,'A').getByRole('button',{name:'Edit',exact:true});assert.equal(await active(edit),true);
    await page.keyboard.press('Enter');await waitPending(page,1);await resolve(page,'fictional-a');await titleInput(page).waitFor();
    await titleInput(page).fill('Unsaved fictional change');await titleInput(page).evaluate(el=>el.setSelectionRange(2,7));
    await rename(page,'Final fictional client label');
    assert.equal(await card(page,'A').getByText('Second fictional client label',{exact:true}).count(),1);
    assert.equal(await titleInput(page).inputValue(),'Unsaved fictional change');
    assert.deepEqual(await titleInput(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,7]);
    await page.keyboard.press('Escape');await plainDialog(page).waitFor({state:'hidden'});
    await card(page,'A').getByText('Final fictional client label',{exact:true}).waitFor();
    // Native dialog focus returns to the invoking action; queue refresh restores
    // the matching replacement row, not the detached original control.
    assert.equal(await active(card(page,'A').getByRole('button',{name:'Edit',exact:true})),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    assert.deepEqual((await evidence(page)).writes,[]);assert.deepEqual((await evidence(page)).reads,['fictional-a']);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
});
test('native modal focus and typed values survive an out-of-order older edit result',{timeout:120000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const width of [320,1440]){
   const {page,context,requests,errors}=await fixture(browser,width);
   try{
    const edit=letter=>card(page,letter).getByRole('button',{name:'Edit',exact:true});
    await keyOpen(edit('A'),page);await waitPending(page,1);
    await keyOpen(edit('B'),page);await waitPending(page,2);
    await resolve(page,'fictional-b');await titleInput(page).waitFor();
    assert.equal(await titleInput(page).inputValue(),'Fictional wedding B');
    assert.equal(await active(titleInput(page)),true);
    await titleInput(page).fill('Unsaved newer fictional project');await titleInput(page).evaluate(el=>el.setSelectionRange(2,8));
    const dialogForm=await plainDialog(page).locator('form').elementHandle();await resolve(page,'fictional-a');
    // The earlier mocked promise resumes synchronously before this check;
    // let pending promise microtasks finish without a timing guess.
    await page.evaluate(async()=>{await Promise.resolve();await Promise.resolve();});
    assert.equal(await dialogForm.evaluate(el=>el.isConnected),true);
    assert.equal(await titleInput(page).inputValue(),'Unsaved newer fictional project');
    assert.deepEqual(await titleInput(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,8]);
    await page.keyboard.press('Escape');await plainDialog(page).waitFor({state:'hidden'});assert.equal(await active(edit('B')),true);
    assert.deepEqual((await evidence(page)).reads,['fictional-a','fictional-b']);assert.deepEqual((await evidence(page)).writes,[]);
    assert.deepEqual((await evidence(page)).notes,[]);assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
});
