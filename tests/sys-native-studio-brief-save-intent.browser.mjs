import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Native Chromium exact ordinary received-brief form/close/focus callbacks.
// Deferred fictional Record/Review results and inert worktables only. No
// actual storage, records, authorization, staff decisions, API or media.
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
 state,field,
 take("dialog.addEventListener('close',()=>{","\nfunction getDialog"),
 take('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm'),
 take('function briefDesk(p){','\nfunction overview')
].join('\n');
const prelude=`const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
 const BRIEF_FIELDS={partnerOne:'Partner one',partnerTwo:'Partner two',date:'Event date',venue:'Venue'};
 const rows=[{id:'fictional-a',title:'Fictional project A',partnerOne:'Fictional A',briefRevisions:[]},
 {id:'fictional-b',title:'Fictional project B',partnerOne:'Fictional B',briefRevisions:[{id:'fictional-revision-b',fields:[{key:'partnerOne',baseline:'Fictional B',proposed:'Fictional proposed B'}]}]}];
 let tabProject='fictional-a';
 const notes=[],draws=[],frames=[],operations=[],pending=[];
 const projects=()=>structuredClone(rows);
 const announce=msg=>{notes.push(msg);notice.textContent=msg;};
 const operation=(kind,...args)=>new Promise((resolve,reject)=>{
  const copy=structuredClone(args);operations.push({kind,args:copy});
  pending.push({settled:false,resolve(){
   const project=rows.find(p=>p.id===copy[0].id);
   if(kind==='record')project.briefRevisions.push({id:'fictional-revision-'+operations.length,fields:[{key:'partnerOne',baseline:project.partnerOne,proposed:copy[1].partnerOne}]});
   else{const rev=project.briefRevisions.find(r=>r.id===copy[1]);rev.fields[0].decision={action:copy[2].partnerOne,previous:project.partnerOne};}
   resolve();
  },reject});
 });
 const recordReceivedBrief=(...args)=>operation('record',...args),decideReceivedBrief=(...args)=>operation('review',...args);
 // Capture exact scheduled callback and release it via native rAF on demand,
 // allowing deterministic navigation/modal changes before a delayed frame.
 const requestAnimationFrame=fn=>{frames.push(fn)};
 const openOther=()=>getDialog('Other fictional task',formField('Unrelated working note','other','','',true),'OK',()=>{});
 function draw(){${reset}draws.push([route,tabProject]);
  if(route==='overview'){
   const p=projects().find(x=>x.id===tabProject),pending=p.briefRevisions.some(r=>r.fields.some(f=>!f.decision));
   main.innerHTML='<section><h1>'+e(p.title)+'</h1><button type="button" data-brief class="sk-button secondary">'+(pending?'Review received details':'Record a received brief')+'</button> <button type="button" data-other class="sk-button secondary">Other fictional task</button></section>';
   main.querySelector('[data-brief]').onclick=()=>briefDesk(p);
   main.querySelector('[data-other]').onclick=openOther;
  }else if(route==='album'){
   main.innerHTML='<section><h1>Fictional Album worktable</h1><button type="button" data-other class="sk-button secondary">Other fictional task</button></section>';
   main.querySelector('[data-other]').onclick=openOther;
  }else throw Error('Unexpected synthetic route');
 };
 `;
const suffix=`route='overview';draw();window.fixture={
 navigate(routeName,project=tabProject){route=routeName;tabProject=project;draw();},
 operationCount:()=>pending.length,
 async settle(index){const item=pending[index];if(!item||item.settled)throw Error('No pending fictional operation');item.settled=true;item.resolve();await Promise.resolve();await Promise.resolve();},
 async flushFrames(){for(const fn of frames.splice(0))await new Promise(resolve=>window.requestAnimationFrame(time=>{fn(time);resolve();}));},
 evidence:()=>({notes:[...notes],draws:structuredClone(draws),operations:structuredClone(operations),frames:frames.length,pendingBrief:briefRefreshProject})
 };`;
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="sk-column"><main id="studio-main" tabindex="-1" class="sk-main" aria-label="Photo Studio workspace"></main></div><dialog id="sk-dialog" class="sk-dialog" aria-labelledby="sk-dialog-title"></dialog><div id="sk-notice" class="sk-notice" role="status" aria-live="polite"></div></body></html>';
async function fixture(browser,width){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
 await context.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html);
 await page.evaluate(body=>new Function(body)(),prelude+'\n'+pieces+'\n'+suffix);
 return {page,context,requests,errors};
}
const modal=page=>page.locator('dialog[open]');
const brief=page=>page.locator('[data-brief]');
const working=page=>modal(page).getByLabel('Unrelated working note',{exact:true});
const evidence=page=>page.evaluate(()=>window.fixture.evidence());
async function keyClick(page,button){await button.focus();assert.equal(await button.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');}
async function submit(page,label){await keyClick(page,modal(page).getByRole('button',{name:label,exact:true}));}
async function closed(page){await modal(page).waitFor({state:'hidden'});await page.locator('#sk-dialog form').waitFor({state:'detached'});}
async function cancel(page){await keyClick(page,modal(page).getByRole('button',{name:'Cancel',exact:true}));await closed(page);}
async function openOther(page){await keyClick(page,page.getByRole('button',{name:'Other fictional task',exact:true}));await working(page).waitFor();}
const waitOperation=(page,n)=>page.waitForFunction(n=>window.fixture.operationCount()===n,n);
const settle=(page,n)=>page.evaluate(n=>window.fixture.settle(n),n);
const flushFrames=page=>page.evaluate(()=>window.fixture.flushFrames());
async function openRecord(page,name){await keyClick(page,brief(page));await modal(page).getByLabel('Partner one',{exact:true}).fill(name);}
async function openReview(page){await keyClick(page,brief(page));await modal(page).locator('select[name="partnerOne"]').selectOption('keep');}
for(const width of [320,1440])test('native received brief Record/Review continuity and current delayed focus at '+width+'px',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const {page,context,requests,errors}=await fixture(browser,width);
  try{
   await openRecord(page,'Fictional proposed A');await submit(page,'Save for review');await waitOperation(page,1);
   await cancel(page);await page.evaluate(()=>window.fixture.navigate('album'));await openOther(page);
   await working(page).fill('Current unsaved fictional note');await working(page).focus();await working(page).evaluate(el=>el.setSelectionRange(2,8));
   const newer=await modal(page).locator('form').elementHandle();
   await settle(page,0);await flushFrames(page);
   assert.equal(await newer.evaluate(el=>el.isConnected),true);assert.equal(await working(page).inputValue(),'Current unsaved fictional note');
   assert.deepEqual(await working(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,8]);
   let seen=await evidence(page);assert.deepEqual(seen.draws,[['overview','fictional-a'],['album','fictional-a']]);assert.deepEqual(seen.notes,[]);assert.equal(seen.frames,0);
   await cancel(page);await page.evaluate(()=>window.fixture.navigate('overview','fictional-b'));
   // Same-project older Review completion must defer background refresh while
   // another modal is active, then refresh silently after Escape.
   await openReview(page);await submit(page,'Save decisions');await waitOperation(page,2);await cancel(page);await openOther(page);
   await working(page).fill('Current same-project fictional note');await working(page).focus();await working(page).evaluate(el=>el.setSelectionRange(3,9));
   const same=await modal(page).locator('form').elementHandle();await settle(page,1);
   assert.equal(await same.evaluate(el=>el.isConnected),true);assert.equal(await working(page).inputValue(),'Current same-project fictional note');
   assert.deepEqual(await working(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,3,9]);
   assert.equal(await brief(page).textContent(),'Review received details');
   seen=await evidence(page);assert.equal(seen.pendingBrief,'fictional-b');assert.equal(seen.frames,0);assert.deepEqual(seen.notes,[]);assert.equal(seen.draws.length,3);
   await page.keyboard.press('Escape');await closed(page);await brief(page).filter({hasText:'Record a received brief'}).waitFor();
   seen=await evidence(page);assert.equal(seen.pendingBrief,null);assert.equal(seen.draws.length,4);
   // A current ordinary Record save still announces and restores focus to the
   // exact same Overview button after the native animation frame.
   await openRecord(page,'Fictional new proposed B');await submit(page,'Save for review');await waitOperation(page,3);await settle(page,2);await closed(page);
   await brief(page).filter({hasText:'Review received details'}).waitFor();
   seen=await evidence(page);assert.equal(seen.frames,1);await flushFrames(page);
   assert.equal(await brief(page).evaluate(el=>el===document.activeElement),true);
   // A later current Review save schedules a frame, but a newer modal opened
   // before that frame must retain actual native keyboard focus and selection.
   await openReview(page);await submit(page,'Save decisions');await waitOperation(page,4);await settle(page,3);await closed(page);
   assert.equal((await evidence(page)).frames,1);await openOther(page);
   await working(page).fill('Newest fictional note');await working(page).focus();await working(page).evaluate(el=>el.setSelectionRange(2,6));
   await flushFrames(page);
   assert.deepEqual(await working(page).evaluate(el=>[el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,2,6]);assert.equal(await working(page).inputValue(),'Newest fictional note');
   seen=await evidence(page);
   assert.deepEqual(seen.notes,['Brief saved on this browser. Nothing was published or sent.','Brief saved on this browser. Nothing was published or sent.']);
   assert.deepEqual(seen.draws,[['overview','fictional-a'],['album','fictional-a'],['overview','fictional-b'],['overview','fictional-b'],['overview','fictional-b'],['overview','fictional-b']]);
   assert.deepEqual(seen.operations.map(o=>[o.kind,o.args[0].id,o.kind==='record'?o.args[1].partnerOne:o.args[2].partnerOne]),[
    ['record','fictional-a','Fictional proposed A'],['review','fictional-b','keep'],['record','fictional-b','Fictional new proposed B'],['review','fictional-b','keep']
   ]);
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }finally{await context.close();}
 }finally{await browser.close();}
});
