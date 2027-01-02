import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Native Chromium exact ordinary local project confirmation, draw and picker.
// Fictional deferred removal projections and synthetic mounted worktable only.
// No actual deletion, storage, records, media, authorization, app server or API.
const app=readFileSync(new URL('../studio-source/web/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../studio-source/web/app.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style/i);
const take=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a,start);return app.slice(a,b)};
const state=app.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=app.match(/^const formField=.*;$/m)?.[0];
assert.ok(state&&field);
const pieces=[
 take('const e=x=>','\nconst lines='),
 take('const lines=','\ndocument.querySelectorAll'),
 take('const labels=','\nfunction announce'),
 take('const stageOf=','\n// Keep'),
 take('function project(list){','\nlet cleanup'),
 state,field,
 take("dialog.addEventListener('close',()=>{","\nfunction getDialog"),
 take('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm'),
 take('function deleteRecord(kind,item){','\nfunction briefDesk'),
 take('const projectFilters=','\nconst loaders='),
 take('function syncProjectPicker(ps,p){','\npick.onchange')
].join('\n');
const prelude=`const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),pick=$('#sk-project-select'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
 const stages=['Planning','Gallery selection','Album design','Ready for delivery','Delivered'];
 let rows=['A','B','C'].map(letter=>({id:'fictional-'+letter.toLowerCase(),title:'Fictional project '+letter,stage:'Planning'}));
 let tabProject='fictional-b';const calls=[],notes=[],pins=[],cleanupCalls=[],mounts=[],pending=[];
 const projects=()=>structuredClone(rows),clients=()=>[],getActive=()=>rows[0]?.id||'';
 const pinProject=id=>{pins.push(id);tabProject=id;};
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const fail=()=>{throw Error('Unrelated operation forbidden in inert fixture');};
 const choose=fail,projectForm=fail,clientForm=fail,removeClient=fail,overview=fail;
 const makeContext=p=>p;
 const removeProject=id=>new Promise((resolve,reject)=>{
  calls.push(id);pending.push({settled:false,resolve(){rows=rows.filter(row=>row.id!==id);resolve();},reject});
 });
 const syntheticMount=async(host,p)=>{
  mounts.push(p.id);host.innerHTML='<section><h1>Fictional Album '+e(p.title)+'</h1><label>Fictional local working note<textarea id="working-note"></textarea></label></section>';
  return ()=>cleanupCalls.push(p.id);
 };
 const loaders={album:async()=>syntheticMount};`;
const suffix=`async function start(){await draw();window.fixture={
 async navigate(route,project=tabProject){tabProject=project;location.hash='#'+route;await draw();},
 operationCount:()=>pending.length,
 async settle(index){const result=pending[index];if(!result||result.settled)throw Error('No pending fictional projection');result.settled=true;result.resolve();await Promise.resolve();await Promise.resolve();},
 evidence:()=>({calls:[...calls],notes:[...notes],pins:[...pins],cleanupCalls:[...cleanupCalls],mounts:[...mounts],pinned:tabProject,rows:rows.map(p=>p.id)})
 };};return start();`;
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="sk-column"><label>Current project<select id="sk-project-select"></select></label><main id="studio-main" tabindex="-1" class="sk-main" aria-label="Photo Studio workspace"></main></div><dialog id="sk-dialog" class="sk-dialog" aria-labelledby="sk-dialog-title"></dialog><div id="sk-notice" class="sk-notice" role="status" aria-live="polite"></div></body></html>';
async function fixture(browser,width){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html);
 await page.evaluate(body=>new Function('location',body)({hash:'#projects'}),prelude+'\n'+pieces+'\n'+suffix);
 return {page,context,requests,errors};
}
const card=(page,letter)=>page.locator('.sk-record').filter({has:page.getByRole('heading',{name:'Fictional project '+letter,exact:true})});
const modal=page=>page.locator('dialog[open]');
const picker=page=>page.locator('#sk-project-select');
const working=page=>page.locator('#working-note');
const evidence=page=>page.evaluate(()=>window.fixture.evidence());
const pickerState=page=>picker(page).evaluate(el=>({value:el.value,disabled:el.disabled,options:Array.from(el.options).map(o=>[o.text,o.value,o.disabled])}));
async function keyClick(page,button){await button.focus();assert.equal(await button.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');}
async function openConfirm(page,letter){
 await keyClick(page,card(page,letter).getByRole('button',{name:'Delete',exact:true}));
 await modal(page).getByRole('heading',{name:'Delete project?',exact:true}).waitFor();
 assert.match(await modal(page).textContent(),new RegExp('Fictional project '+letter));
 assert.match(await modal(page).textContent(),/permanently removes this project’s local proofs, album versions, saved cards and settings/);
}
async function confirm(page){await keyClick(page,modal(page).getByRole('button',{name:'Delete project',exact:true}));}
async function closed(page){await modal(page).waitFor({state:'hidden'});await page.locator('#sk-dialog form').waitFor({state:'detached'});}
async function cancel(page){await keyClick(page,modal(page).getByRole('button',{name:'Cancel',exact:true}));await closed(page);}
const waitOperation=(page,n)=>page.waitForFunction(n=>window.fixture.operationCount()===n,n);
const settle=(page,index)=>page.evaluate(index=>window.fixture.settle(index),index);
const navigate=(page,route,project)=>page.evaluate(({route,project})=>window.fixture.navigate(route,project),{route,project});
for(const width of [320,1440])test('native stale non-active project response preserves working DOM and active/last fallback is retained at '+width+'px',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const {page,context,requests,errors}=await fixture(browser,width);
  try{
   assert.equal(await picker(page).inputValue(),'fictional-b');
   await openConfirm(page,'A');assert.deepEqual((await evidence(page)).calls,[]);await confirm(page);await waitOperation(page,1);
   assert.equal(await modal(page).getByRole('button',{name:'Delete project',exact:true}).isDisabled(),true);
   await cancel(page);await navigate(page,'album','fictional-b');await working(page).fill('Current unrelated fictional worktable note');
   await working(page).focus();await working(page).evaluate(el=>el.setSelectionRange(3,10));const original=await working(page).elementHandle();
   await settle(page,0);
   assert.equal(await original.evaluate(el=>el.isConnected),true);assert.equal(await working(page).inputValue(),'Current unrelated fictional worktable note');
   assert.deepEqual(await working(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,3,10]);
   assert.deepEqual(await pickerState(page),{value:'fictional-b',disabled:false,options:[['Fictional project B','fictional-b',false],['Fictional project C','fictional-c',false]]});
   let seen=await evidence(page);assert.deepEqual(seen.cleanupCalls,[]);assert.deepEqual(seen.mounts,['fictional-b']);assert.deepEqual(seen.calls,['fictional-a']);
   assert.deepEqual(seen.notes,[]);assert.deepEqual(seen.pins,[]);assert.equal(seen.pinned,'fictional-b');
   // If the response removes the exact current pinned project, keep the
   // existing essential fallback and cleanup instead of showing stale work.
   await navigate(page,'projects','fictional-b');await openConfirm(page,'B');await confirm(page);await waitOperation(page,2);
   await cancel(page);await navigate(page,'album','fictional-b');await working(page).fill('Fictional now-removed project note');
   const before=await working(page).elementHandle();await settle(page,1);
   await page.getByRole('heading',{name:'This project is no longer available',exact:true}).waitFor();
   assert.equal(await before.evaluate(el=>el.isConnected),false);assert.match(await page.locator('#studio-main').textContent(),/This tab did not open another project automatically/);
   assert.deepEqual(await pickerState(page),{value:'',disabled:false,options:[['Choose a project','',true],['Fictional project C','fictional-c',false]]});
   seen=await evidence(page);assert.deepEqual(seen.cleanupCalls,['fictional-b','fictional-b']);assert.deepEqual(seen.mounts,['fictional-b','fictional-b']);
   assert.deepEqual(seen.notes,['Deleted project.']);assert.deepEqual(seen.pins,[]);assert.equal(seen.pinned,'fictional-b');
   // Final pinned project removal retains the disabled empty picker and no
   // automatic repin, once the fake response arrives.
   await navigate(page,'projects','fictional-c');await openConfirm(page,'C');await confirm(page);await waitOperation(page,3);
   await cancel(page);await navigate(page,'album','fictional-c');await settle(page,2);
   await page.getByRole('heading',{name:'This project is no longer available',exact:true}).waitFor();
   assert.deepEqual(await pickerState(page),{value:'',disabled:true,options:[['No project','',false]]});
   seen=await evidence(page);assert.deepEqual(seen.calls,['fictional-a','fictional-b','fictional-c']);assert.deepEqual(seen.rows,[]);
   assert.deepEqual(seen.cleanupCalls,['fictional-b','fictional-b','fictional-c']);assert.deepEqual(seen.mounts,['fictional-b','fictional-b','fictional-c']);
   assert.deepEqual(seen.notes,['Deleted project.','Deleted project.']);assert.deepEqual(seen.pins,[]);assert.equal(seen.pinned,'fictional-c');
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }finally{await context.close();}
 }finally{await browser.close();}
});
