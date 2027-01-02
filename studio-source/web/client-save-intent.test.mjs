import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing ordinary client modal callbacks, fictional deferred explicit saves.
// No browser storage, worker, API, real records, identity or media.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const state=source.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=source.match(/^const formField=.*;$/m)?.[0];
const esc=source.match(/^const e=x=>[^\n]+;/m)?.[0];
function extract(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)}
assert.ok(state&&field&&esc);
const close=extract("dialog.addEventListener('close',()=>{","\nfunction getDialog");
const dialogSource=extract('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm');
const clientSource=extract('function clientForm(c){','\nfunction deleteRecord');
const drawReset=extract('async function draw(){','if(typeof cleanup').slice('async function draw(){'.length);
function fixture(){
 const rows=[{id:'fictional-a',name:'Fictional A',email:'',phone:'',note:'Fictional A note'},{id:'fictional-b',name:'Fictional B',email:'',phone:'',note:'Fictional B note'}];
 const writes=[],notes=[],draws=[],refreshes=[],pending=[];
 const dialog={open:false,form:null,markup:'',
  set innerHTML(html){this.markup=html;this.form={vals:{},cancel:{},submit:{disabled:false},error:{textContent:''},reportValidity:()=>true}},
  get innerHTML(){return this.markup},
  close(){if(!this.open)return;this.open=false;this.closed();},
  showModal(){this.open=true},addEventListener(name,fn){assert.equal(name,'close');this.closed=fn},
  replaceChildren(){this.form=null;this.markup=''}
 };
 const $=(sel,root)=>{
  if(root===dialog&&sel==='form')return dialog.form;
  if(root===dialog&&sel==='[data-cancel]')return dialog.form.cancel;
  if(root?.submit&&sel==='[type=submit]')return root.submit;
  if(root?.error&&sel==='.sk-error')return root.error;
  throw Error('Unexpected inert selector '+sel);
 };
 const update=(c,expected)=>{
  writes.push({data:structuredClone(c),expected:expected===undefined?undefined:structuredClone(expected)});
  return new Promise((resolve,reject)=>pending.push({resolve(){
   const i=rows.findIndex(row=>row.id===c.id);if(i<0)rows.push(structuredClone(c));else rows[i]=structuredClone(c);resolve();
  },reject}));
 };
 const FormData=function(f){return Object.entries(f.vals)};
 const run=new Function('dialog','$','clients','fresh','updateClient','recordDraw','recordRefresh','announce','FormData',
  state+'\n'+esc+'\n'+field+'\n'+close+'\n'+dialogSource+'\n'+clientSource+`
  route='clients';refreshProjectQueue=()=>recordRefresh();
  function resetView(){${drawReset}if(route==='projects')refreshProjectQueue=()=>recordRefresh();}
  function draw(){recordDraw(route);resetView();}
  return {edit:clientForm,other:()=>getDialog('Other fictional task','<p>Other task</p>','OK',()=>{}),
   navigate:r=>{route=r;resetView();},
   pendingClient:()=>typeof clientQueuePending!=='undefined'&&clientQueuePending,pendingProject:()=>projectQueuePending};
  `);
 const actions=run(dialog,$,()=>structuredClone(rows),()=> 'fictional-new',update,r=>draws.push(r),()=>refreshes.push(true),m=>notes.push(m),FormData);
 const submit=(f,vals)=>{f.vals={...vals};return f.onsubmit({preventDefault(){}})};
 return {...actions,rows,writes,notes,draws,refreshes,pending,dialog,submit};
}
test('current explicit edit saves exact opened baseline, closes and redraws once with existing success',async()=>{
 const f=fixture();const old=f.rows[0];f.edit(old);const form=f.dialog.form;
 const pending=f.submit(form,{name:' Fictional updated A ',note:'Fictional edited note'});
 assert.equal(form.submit.disabled,true);
 assert.deepEqual(f.writes,[{data:{...old,name:'Fictional updated A',note:'Fictional edited note'},expected:old}]);
 f.pending[0].resolve();await pending;
 assert.equal(f.dialog.open,false);assert.deepEqual(f.draws,['clients']);assert.deepEqual(f.notes,['Client updated.']);assert.equal(f.pendingClient(),false);
});
test('current failed edit keeps entered data, displays failure and only saves on deliberate retry',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,vals={name:'Typed fictional A',note:'Typed fictional note'};
 const first=f.submit(form,vals);f.pending[0].reject(Error('Fictional current save failure'));await first;
 assert.equal(f.dialog.form,form);assert.equal(f.dialog.open,true);assert.deepEqual(form.vals,vals);
 assert.equal(form.error.textContent,'Fictional current save failure');assert.equal(form.submit.disabled,false);
 assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.equal(f.writes.length,1);
 const retry=f.submit(form,vals);f.pending[1].resolve();await retry;
 assert.equal(f.writes.length,2);assert.deepEqual(f.draws,['clients']);assert.deepEqual(f.notes,['Client updated.']);assert.equal(f.dialog.open,false);
});
test('older save while newer client modal is open defers Clients refresh and preserves typed modal',async()=>{
 const f=fixture();f.edit(f.rows[0]);const old=f.dialog.form,done=f.submit(old,{name:'Saved fictional A'});
 old.cancel.onclick();f.edit(f.rows[1]);const newer=f.dialog.form;newer.vals={name:'Unsaved fictional B',note:'Typed B note'};
 f.pending[0].resolve();await done;
 assert.equal(f.rows[0].name,'Saved fictional A');assert.equal(f.writes.length,1);
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{name:'Unsaved fictional B',note:'Typed B note'});
 assert.equal(newer.error.textContent,'');assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);
 assert.equal(f.pendingClient(),true);newer.cancel.onclick();assert.equal(f.pendingClient(),false);
 assert.deepEqual(f.draws,['clients']);assert.equal(f.dialog.open,false);
});
test('older explicit save after Cancel refreshes only the current Clients list, without stale announcement',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,done=f.submit(form,{name:'Saved fictional A'});
 form.cancel.onclick();f.pending[0].resolve();await done;
 assert.equal(f.dialog.open,false);assert.equal(f.writes.length,1);assert.equal(f.rows[0].name,'Saved fictional A');
 assert.deepEqual(f.draws,['clients']);assert.deepEqual(f.notes,[]);assert.equal(f.pendingClient(),false);
});
test('older explicit save cannot redraw or announce over a different current Album worktable',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,done=f.submit(form,{name:'Saved fictional A'});
 form.cancel.onclick();f.navigate('album');f.pending[0].resolve();await done;
 assert.equal(f.rows[0].name,'Saved fictional A');assert.equal(f.writes.length,1);
 assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.refreshes,[]);
 assert.equal(f.pendingClient(),false);assert.equal(f.pendingProject(),false);
});
test('older explicit save on Projects uses existing queue refresh instead of full worktable redraw',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,done=f.submit(form,{name:'Saved fictional A'});
 form.cancel.onclick();f.navigate('projects');f.pending[0].resolve();await done;
 assert.deepEqual(f.refreshes,[true]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);
 assert.equal(f.writes.length,1);assert.equal(f.rows[0].name,'Saved fictional A');
});
test('older explicit save on Projects defers existing queue refresh while current modal is open',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,done=f.submit(form,{name:'Saved fictional A'});
 form.cancel.onclick();f.navigate('projects');f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional project task'};
 f.pending[0].resolve();await done;
 assert.equal(f.dialog.form,newer);assert.equal(f.dialog.open,true);assert.deepEqual(newer.vals,{note:'Current fictional project task'});
 assert.equal(f.pendingProject(),true);assert.deepEqual(f.refreshes,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);
 newer.cancel.onclick();assert.equal(f.pendingProject(),false);assert.deepEqual(f.refreshes,[true]);assert.equal(f.writes.length,1);
});
test('deferred Clients refresh is dropped when the current worktable has changed',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,done=f.submit(form,{name:'Saved fictional A'});
 form.cancel.onclick();f.other();const newer=f.dialog.form;f.pending[0].resolve();await done;
 assert.equal(f.pendingClient(),true);f.navigate('album');newer.cancel.onclick();
 assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.equal(f.pendingClient(),false);
});
test('stale failed save does not change newer modal or its values or notice',async()=>{
 const f=fixture();f.edit(f.rows[0]);const form=f.dialog.form,done=f.submit(form,{name:'Unsaved fictional A'});
 form.cancel.onclick();f.edit(f.rows[1]);const newer=f.dialog.form;newer.vals={name:'Current fictional B'};
 f.pending[0].reject(Error('Fictional stale error'));await done;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{name:'Current fictional B'});assert.equal(newer.error.textContent,'');
 assert.equal(form.error.textContent,'Fictional stale error');assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.equal(f.writes.length,1);
});
test('current new client explicit create retains stable new ID, normal success',async()=>{
 const f=fixture();f.edit();const form=f.dialog.form,done=f.submit(form,{name:'New fictional client'});
 assert.deepEqual(f.writes,[{data:{name:'New fictional client',id:'fictional-new'},expected:undefined}]);
 f.pending[0].resolve();await done;assert.equal(f.rows.at(-1).id,'fictional-new');
 assert.deepEqual(f.draws,['clients']);assert.deepEqual(f.notes,['Client created in this browser.']);assert.equal(f.dialog.open,false);
});
