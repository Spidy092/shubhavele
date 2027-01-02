import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Actual ordinary local received-brief form callbacks with fictional deferred
// explicit Record/Review completions. No storage, API, real data or approval.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const state=source.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=source.match(/^const formField=.*;$/m)?.[0];
const esc=source.match(/^const e=x=>[^\n]+;/m)?.[0];
function extract(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)}
assert.ok(state&&field&&esc);
const close=extract("dialog.addEventListener('close',()=>{","\nfunction getDialog");
const dialogSource=extract('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm');
const briefSource=extract('function briefDesk(p){','\nfunction overview');
const drawReset=extract('async function draw(){','if(typeof cleanup').slice('async function draw(){'.length);
const BRIEF_FIELDS={partnerOne:'Partner one',partnerTwo:'Partner two',date:'Event date',venue:'Venue'};
function fixture(review=false){
 const a={id:'fictional-a',title:'Fictional project A',partnerOne:'Fictional partner A',briefRevisions:review?[{id:'fictional-revision',fields:[{key:'partnerOne',baseline:'Fictional partner A',proposed:'Fictional proposed A'}]}]:[]};
 const b={id:'fictional-b',title:'Fictional project B',briefRevisions:[]};
 const rows=[a,b],operations=[],notes=[],draws=[],refreshes=[],frames=[],focused=[],pending=[];
 const dialog={open:false,form:null,markup:'',
  set innerHTML(html){this.markup=html;this.form={vals:{},cancel:{},submit:{disabled:false},error:{textContent:''},reportValidity:()=>true}},
  get innerHTML(){return this.markup},close(){if(!this.open)return;this.open=false;this.closed();},
  showModal(){this.open=true},addEventListener(name,fn){assert.equal(name,'close');this.closed=fn},replaceChildren(){this.form=null;this.markup=''}
 };
 const $=(sel,root)=>{
  if(root===dialog&&sel==='form')return dialog.form;
  if(root===dialog&&sel==='[data-cancel]')return dialog.form.cancel;
  if(root?.submit&&sel==='[type=submit]')return root.submit;
  if(root?.error&&sel==='.sk-error')return root.error;
  throw Error('Unexpected inert selector '+sel);
 };
 const op=(kind,...args)=>{
  operations.push({kind,args:structuredClone(args)});
  return new Promise((resolve,reject)=>pending.push({resolve,reject}));
 };
 const main={querySelector(sel){assert.equal(sel,'[data-brief]');return {focus:options=>focused.push(options)}}};
 const FormData=function(f){return Object.entries(f.vals)};
 const run=new Function('dialog','$','projects','BRIEF_FIELDS','recordReceivedBrief','decideReceivedBrief','recordDraw','recordRefresh','announce','requestAnimationFrame','main','FormData',
  state+'\n'+esc+'\n'+field+'\n'+close+'\n'+dialogSource+'\n'+briefSource+`
  route='overview';let tabProject='fictional-a';
  function resetView(){${drawReset}if(route==='projects')refreshProjectQueue=()=>recordRefresh();}
  function draw(){recordDraw(route,tabProject);resetView();}
  return {open:briefDesk,other:()=>getDialog('Other fictional task','<p>Other task</p>','OK',()=>{}),
   navigate:(r,p=tabProject)=>{route=r;tabProject=p;resetView();},
   pendingBrief:()=>typeof briefRefreshProject==='undefined'?null:briefRefreshProject,pendingProject:()=>projectQueuePending};
  `);
 const actions=run(dialog,$,()=>structuredClone(rows),BRIEF_FIELDS,(...args)=>op('record',...args),(...args)=>op('decide',...args),(r,p)=>draws.push([r,p]),()=>refreshes.push(true),m=>notes.push(m),f=>frames.push(f),main,FormData);
 const submit=(f,vals)=>{f.vals={...vals};return f.onsubmit({preventDefault(){}})};
 const openedValues=review?{partnerOne:'use'}:{partnerOne:'Fictional proposed A',partnerTwo:'',date:'',venue:''};
 const flushFrames=()=>{for(const f of frames.splice(0))f()};
 return {...actions,a,b,rows,operations,notes,draws,refreshes,frames,focused,pending,dialog,submit,openedValues,flushFrames};
}
for(const review of [false,true]){
 const label=review?'Review':'Record';
 test(label+' current explicit save keeps existing exact operation, notice, close and guarded focus',async()=>{
  const f=fixture(review);f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);
  assert.equal(form.submit.disabled,true);
  assert.deepEqual(f.operations,[review?{kind:'decide',args:[f.a,'fictional-revision',f.openedValues]}:{kind:'record',args:[f.a,f.openedValues]}]);
  f.pending[0].resolve();await done;
  assert.equal(f.dialog.open,false);assert.deepEqual(f.draws,[['overview','fictional-a']]);
  assert.deepEqual(f.notes,['Brief saved on this browser. Nothing was published or sent.']);assert.equal(f.frames.length,1);
  f.flushFrames();assert.deepEqual(f.focused,[{preventScroll:true}]);assert.equal(f.operations.length,1);
 });
 test(label+' current failure retains entered fields and explicit retry only',async()=>{
  const f=fixture(review);f.open(f.a);const form=f.dialog.form,first=f.submit(form,f.openedValues);
  f.pending[0].reject(Error('Fictional current failure'));await first;
  assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,form);assert.deepEqual(form.vals,f.openedValues);
  assert.equal(form.error.textContent,'Fictional current failure');assert.equal(form.submit.disabled,false);
  assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);assert.equal(f.operations.length,1);
  const retry=f.submit(form,f.openedValues);f.pending[1].resolve();await retry;
  assert.equal(f.operations.length,2);assert.equal(f.dialog.open,false);assert.equal(f.draws.length,1);assert.equal(f.notes.length,1);
 });
 test(label+' stale success cannot redraw, announce or schedule focus over other worktable and newer modal',async()=>{
  const f=fixture(review);f.open(f.a);const old=f.dialog.form,done=f.submit(old,f.openedValues);
  old.cancel.onclick();f.navigate('album');f.other();const newer=f.dialog.form;newer.vals={note:'Typed unrelated fictional note'};
  f.pending[0].resolve();await done;f.flushFrames();
  assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Typed unrelated fictional note'});assert.equal(newer.error.textContent,'');
  assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.focused,[]);
  assert.equal(f.operations.length,1);assert.equal(f.pendingBrief(),null);
 });
 test(label+' stale same-project Overview completion defers one refresh while current modal remains open',async()=>{
  const f=fixture(review);f.open(f.a);const old=f.dialog.form,done=f.submit(old,f.openedValues);old.cancel.onclick();
  f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional unsaved note'};
  f.pending[0].resolve();await done;
  assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Current fictional unsaved note'});
  assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);
  assert.equal(f.pendingBrief(),'fictional-a');newer.cancel.onclick();
  assert.deepEqual(f.draws,[['overview','fictional-a']]);assert.equal(f.pendingBrief(),null);assert.equal(f.operations.length,1);
 });
}
test('stale same-project Overview completion after Cancel refreshes silently when no modal is open',async()=>{
 const f=fixture();f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);form.cancel.onclick();
 f.pending[0].resolve();await done;
 assert.deepEqual(f.draws,[['overview','fictional-a']]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);assert.equal(f.pendingBrief(),null);
});
test('stale brief completion cannot refresh another exact project Overview',async()=>{
 const f=fixture(true);f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);
 form.cancel.onclick();f.navigate('overview','fictional-b');f.pending[0].resolve();await done;
 assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);assert.equal(f.pendingBrief(),null);
});
test('deferred same-project Overview refresh is cleared by existing view navigation reset',async()=>{
 const f=fixture();f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);form.cancel.onclick();
 f.other();const newer=f.dialog.form;f.pending[0].resolve();await done;assert.equal(f.pendingBrief(),'fictional-a');
 f.navigate('overview','fictional-b');newer.cancel.onclick();assert.equal(f.pendingBrief(),null);assert.deepEqual(f.draws,[]);
});
test('stale review completion on Projects uses existing search/queue refresh without whole redraw',async()=>{
 const f=fixture(true);f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);form.cancel.onclick();
 f.navigate('projects');f.pending[0].resolve();await done;
 assert.deepEqual(f.refreshes,[true]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);
});
test('stale review completion on Projects defers existing queue while current modal open',async()=>{
 const f=fixture(true);f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);form.cancel.onclick();f.navigate('projects');
 f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional project edit'};
 f.pending[0].resolve();await done;
 assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Current fictional project edit'});
 assert.equal(f.pendingProject(),true);assert.deepEqual(f.refreshes,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);
 newer.cancel.onclick();assert.equal(f.pendingProject(),false);assert.deepEqual(f.refreshes,[true]);
});
test('current success frame does not move focus after navigation or opening a newer modal',async()=>{
 for(const change of ['navigation','dialog']){
  const f=fixture();f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);
  f.pending[0].resolve();await done;assert.equal(f.frames.length,1);
  if(change==='navigation')f.navigate('overview','fictional-b');else f.other();
  f.flushFrames();assert.deepEqual(f.focused,[],change);
 }
});
test('older failed review remains isolated from newer dialog',async()=>{
 const f=fixture(true);f.open(f.a);const form=f.dialog.form,done=f.submit(form,f.openedValues);form.cancel.onclick();
 f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional note'};f.pending[0].reject(Error('Fictional stale failure'));await done;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Current fictional note'});assert.equal(newer.error.textContent,'');
 assert.equal(form.error.textContent,'Fictional stale failure');assert.deepEqual(f.notes,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.frames,[]);
 assert.equal(f.operations.length,1);
});

for(const review of [false,true]){
 test((review?'Review':'Record')+' deliberate valid retry clears only the previous attempt alert while pending',async()=>{
  const f=fixture(review);f.open(f.a);const form=f.dialog.form,vals=f.openedValues;
  const first=f.submit(form,vals);f.pending[0].reject(Error('Fictional first attempt failed'));await first;
  assert.equal(form.error.textContent,'Fictional first attempt failed');assert.equal(form.submit.disabled,false);
  form.reportValidity=()=>false;await f.submit(form,vals);
  assert.equal(form.error.textContent,'Fictional first attempt failed');assert.equal(form.submit.disabled,false);assert.equal(f.operations.length,1);
  form.reportValidity=()=>true;const retry=f.submit(form,vals);
  try{
   assert.equal(form.submit.disabled,true);assert.equal(form.error.textContent,'');assert.equal(f.operations.length,2);
   assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,form);assert.deepEqual(form.vals,vals);
  }finally{f.pending[1].reject(Error('Fictional second attempt failed'));await retry;}
  assert.equal(form.error.textContent,'Fictional second attempt failed');assert.equal(form.submit.disabled,false);
  assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,form);assert.deepEqual(form.vals,vals);
  assert.equal(f.operations.length,2);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.frames,[]);
 });
}
