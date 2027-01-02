import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Native DOM evidence for three ordinary local interactions only. Actual
// controls/handlers, synthetic metadata and blank spreads, fake deferred
// callbacks. No real storage/media, grants, roles, routing or operations.
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const gallery=read('studio-source/gallery/index.mjs');
const app=read('studio-source/web/app.js');
const css=read('studio-source/web/app.css');
const album=read('studio-source/album/index.js');
const model=read('studio-source/album/model.mjs');
assert.doesNotMatch(css,/@import|url\s*\(|<\/style/i);
function take(source,a,b){
 const start=source.indexOf(a),end=source.indexOf(b,start+a.length);
 assert.ok(start>=0&&end>start,a);return source.slice(start,end);
}
function line(source,part){const lines=source.split('\n').filter(l=>l.includes(part));assert.equal(lines.length,1,part);return lines[0]}
const executable=process.env.LOCAL_CHROMIUM;
async function withPage(width,fn){
 assert.ok(executable,'Use the existing designated Chromium executable');
 const browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',acceptDownloads:false});
  const requests=[],errors=[],downloads=[];
  await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
  try{await fn(page);assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);}
  finally{await context.close();}
 }finally{await browser.close();}
}
const focusIs=locator=>locator.evaluate(el=>el===document.activeElement);
async function keyClick(page,locator){await locator.focus();assert.equal(await focusIs(locator),true);await page.keyboard.press('Enter');}
const blank='<button type="button" id="outside">Outside fixture</button><main id="fixture"></main>';

test('native local Gallery role-preview controls retain own or unrelated focus and exactly one pressed state',{timeout:90000},async()=>{
 const helpers=take(gallery,'const E=','const safeSrc');
 const redraw=take(gallery,' function redrawKeepingFocus',' function turnPage');
 const roles=take(gallery,' function roleButton(r,label){',' function draw(){');
 const markup=line(gallery,"if(!ctx.proofRole)shell.append");
 await withPage(390,async page=>{
  for(const [chosen,label] of [['studio','Photographer'],['family','Family'],['couple','Couple']])for(const focused of [true,false]){
   await page.setContent(blank);
   await page.evaluate(({helpers,redraw,roles,markup,chosen})=>{
    const body=helpers+'\n'+redraw+'\n'+roles+
     "\nconst root=document.querySelector('#fixture'),ctx={};let role=chosen==='studio'?'family':'studio',group='Fictional ceremony',filter='unpicked',page=3,compare=['fictional-a','fictional-b'],lastStatus='Fictional previous status',draws=-1;"+
     "function draw(){draws++;const shell=E('section');"+markup+"root.replaceChildren(shell);}\n"+
     "draw();return ()=>({role,group,filter,page,compare:[...compare],lastStatus,draws});";
    window.galleryFixture=Function('chosen',body)(chosen);
   },{helpers,redraw,roles,markup,chosen});
   const target=page.getByRole('button',{name:label,exact:true}),outside=page.locator('#outside');
   const old=await target.elementHandle();
   assert.equal(await target.getAttribute('aria-pressed'),'false');
   if(focused)await keyClick(page,target);
   else{await outside.focus();await target.evaluate(el=>el.click());}
   assert.equal(await old.evaluate(el=>el.isConnected),false);
   assert.equal(await target.getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#fixture [data-gallery-role][aria-pressed="true"]').count(),1);
   assert.equal(await page.locator('#fixture [data-gallery-role="'+chosen+'"]').count(),1);
   assert.equal(await focusIs(focused?target:outside),true);
   assert.deepEqual(await page.evaluate(()=>window.galleryFixture()),{role:chosen,group:'Fictional ceremony',filter:'',page:1,compare:[],lastStatus:'',draws:1});
   assert.equal(await page.getByText('Role previews are local to this browser. Switching here does not grant anyone access.',{exact:true}).count(),1);
  }
 });
});

test('native received-brief invalid retry preserves previous error; valid retry clears it until a new result',{timeout:90000},async()=>{
 const state=app.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
 const field=app.match(/^const formField=.*;$/m)?.[0];assert.ok(state&&field);
 const pieces=[
  take(app,'const e=x=>','\nconst lines='),state,field,
  take(app,"dialog.addEventListener('close',()=>{","\nfunction getDialog"),
  take(app,'function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm'),
  take(app,'function briefDesk(p){','\nfunction overview')
 ].join('\n');
 const pageMarkup='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main id="studio-main" class="sk-main"><button type="button" data-brief>Open fictional brief</button></main><dialog id="sk-dialog" class="sk-dialog" aria-labelledby="sk-dialog-title"></dialog></body></html>';
 for(const width of [320,1440])await withPage(width,async page=>{
  for(const review of [false,true]){
   await page.setContent(pageMarkup);
   await page.evaluate(({pieces,review})=>{
    const prelude="const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),dialog=$('#sk-dialog');"+
     "const BRIEF_FIELDS={partnerOne:'Partner one',partnerTwo:'Partner two',date:'Event date',venue:'Venue'};"+
     "const row={id:'fictional-project',partnerOne:'Fictional prior',briefRevisions:review?[{id:'fictional-revision',fields:[{key:'partnerOne',baseline:'Fictional prior',proposed:'Fictional proposed'}]}]:[]};"+
     "const projects=()=>[structuredClone(row)],pending=[],calls=[];let tabProject=row.id;"+
     "const operation=(kind,...args)=>new Promise((resolve,reject)=>{calls.push({kind,args:structuredClone(args)});pending.push({resolve,reject});});"+
     "const recordReceivedBrief=(...args)=>operation('record',...args),decideReceivedBrief=(...args)=>operation('review',...args);"+
     "const draw=()=>{throw Error('Unexpected success redraw in failure-only fixture')},announce=()=>{throw Error('Unexpected success notice')};";
    const suffix="route='overview';main.querySelector('[data-brief]').onclick=()=>briefDesk(row);"+
     "return {count:()=>calls.length,evidence:()=>structuredClone(calls),async reject(index,message){pending[index].reject(Error(message));await Promise.resolve();await Promise.resolve();}};";
    window.briefFixture=Function('review',prelude+'\n'+pieces+'\n'+suffix)(review);
    document.addEventListener('submit',event=>event.preventDefault(),true);
   },{pieces,review});
   await keyClick(page,page.getByRole('button',{name:'Open fictional brief',exact:true}));
   const modal=page.locator('dialog[open]');
   const input=modal.locator('[name="partnerOne"]');
   const submit=modal.getByRole('button',{name:review?'Save decisions':'Save for review',exact:true});
   const error=modal.locator('.sk-error[role="alert"]');
   const chosen=review?'keep':'Fictional revised name';
   if(review)await input.selectOption(chosen);else await input.fill(chosen);
   await keyClick(page,submit);await page.waitForFunction(()=>window.briefFixture.count()===1);
   await page.evaluate(()=>window.briefFixture.reject(0,'Fictional previous failure'));
   await error.filter({hasText:'Fictional previous failure'}).waitFor();
   assert.equal(await submit.isEnabled(),true);assert.equal(await input.inputValue(),chosen);
   // Explicit native constraint state is a fixture only, not an extra product rule.
   await input.evaluate(el=>el.setCustomValidity('Fictional invalid retry'));
   await keyClick(page,submit);
   assert.equal(await error.textContent(),'Fictional previous failure');assert.equal(await error.isVisible(),true);
   assert.equal(await page.evaluate(()=>window.briefFixture.count()),1);
   assert.equal(await submit.isEnabled(),true);
   await input.evaluate(el=>el.setCustomValidity(''));
   const original=await modal.locator('form').elementHandle();
   await keyClick(page,submit);await page.waitForFunction(()=>window.briefFixture.count()===2);
   assert.equal(await submit.isDisabled(),true);assert.equal(await error.textContent(),'');assert.equal(await error.isHidden(),true);
   assert.equal(await original.evaluate(el=>el.isConnected),true);assert.equal(await input.inputValue(),chosen);
   await page.evaluate(()=>window.briefFixture.reject(1,'Fictional new failure'));
   await error.filter({hasText:'Fictional new failure'}).waitFor();
   assert.equal(await submit.isEnabled(),true);assert.equal(await input.inputValue(),chosen);
   assert.equal(await original.evaluate(el=>el.isConnected),true);
   const calls=await page.evaluate(()=>window.briefFixture.evidence());
   assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);
   assert.equal(calls[0].kind,review?'review':'record');assert.equal(calls[0].args[0].id,'fictional-project');
   if(review){assert.equal(calls[0].args[1],'fictional-revision');assert.equal(calls[0].args[2].partnerOne,chosen);}
   else assert.equal(calls[0].args[1].partnerOne,chosen);
   await keyClick(page,modal.getByRole('button',{name:'Cancel',exact:true}));
   await modal.waitFor({state:'hidden'});
  }
 });
});

test('native Album Add/Duplicate retains invoking control, exact selected spread and unrelated focus',{timeout:90000},async()=>{
 const pureModel=take(model,'export const LAYOUTS','export function setFrame').replace(/^export /gm,'');
 const button=take(album,'const btn=','\nconst labels=');
 const markup=take(album,"btn('add','+ Add spread')","+btn('up','Move earlier'");
 const browse=take(album,'function browse(i)',' function changed()');
 const add=take(album,"else if(act==='add')"," else if(act==='save-layout')");
 const copy=take(album,"else if(act==='copy')"," else if(act==='up'||act==='down')");
 await withPage(390,async page=>{
  for(const [action,label] of [['add','+ Add spread'],['copy','Duplicate']])for(const focused of [true,false]){
   await page.setContent(blank);
   await page.evaluate(({pureModel,button,markup,browse,add,copy})=>{
    const host=document.querySelector('#fixture');
    // Deterministic fictional IDs, no browser storage or actual media.
    let serial=0;const fakeGlobal={crypto:{randomUUID:()=> 'fictional-generated-'+(++serial)}};
    const body=pureModel+'\n'+button+
     "\nconst original={...spread(),id:'fictional-a',title:'Fictional caption',mode:'panorama'},following={...spread(),id:'fictional-b'};"+
     "const state={spreads:[original,following],proofs:[{id:'fictional-frozen',snapshot:{title:'Unchanged proof'}}]},before=clone(state),writes=[],draws=[];"+
     "let cur=0,side='panorama',which=0;const draw=()=>{draws.push({cur,side,which});host.innerHTML="+markup+";};const persist=()=>writes.push(clone(state));"+
     browse+
     "host.addEventListener('click',e=>{const el=e.target.closest('button');if(!el)return;const act=el.dataset.act,s=state.spreads[cur];if(false){}"+
     add+copy+"});draw();draws.length=0;"+
     "return ()=>({state:clone(state),before,selected:{cur,side,which},draws:clone(draws),writes:clone(writes),distinct:state.spreads[1].panorama!==original.panorama});";
    window.albumFixture=Function('host','globalThis',body)(host,fakeGlobal);
   },{pureModel,button,markup,browse,add,copy});
   const target=page.getByRole('button',{name:label,exact:true}),outside=page.locator('#outside');
   const old=await target.elementHandle();
   if(focused)await keyClick(page,target);else{await outside.focus();await target.evaluate(el=>el.click());}
   assert.equal(await old.evaluate(el=>el.isConnected),false);
   assert.equal(await focusIs(focused?target:outside),true);
   assert.equal(await target.isEnabled(),true);
   const f=await page.evaluate(()=>window.albumFixture()),rows=f.state.spreads;
   assert.equal(rows.length,3);assert.deepEqual(rows[0],f.before.spreads[0]);assert.deepEqual(rows[2],f.before.spreads[1]);
   assert.equal(rows[1].id,'fictional-generated-3');assert.equal(f.distinct,true);
   if(action==='copy')assert.deepEqual(rows[1],{...rows[0],id:rows[1].id,title:'Fictional caption · copy'});
   else assert.deepEqual(rows[1],{...rows[2],id:rows[1].id});
   const selected={cur:1,side:action==='copy'?'panorama':'left',which:0};
   assert.deepEqual(f.selected,selected);assert.deepEqual(f.draws,[selected]);assert.deepEqual(f.writes,[f.state]);
   assert.deepEqual(f.state.proofs,f.before.proofs);
  }
 });
});
