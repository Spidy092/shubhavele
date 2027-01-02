import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing ordinary local client confirmation callback with fake deferred
// explicit results only. No actual deletion, storage, data, authority or API.
// The existing project deletion path is deliberately not invoked.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const state=source.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const esc=source.match(/^const e=x=>[^\n]+;/m)?.[0];
function extract(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)}
assert.ok(state&&esc);
const close=extract("dialog.addEventListener('close',()=>{","\nfunction getDialog");
const dialogSource=extract('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm');
const deleteSource=extract('function deleteRecord(kind,item){','\nfunction briefDesk');
const drawReset=extract('async function draw(){','if(typeof cleanup').slice('async function draw(){'.length);
function fixture(){
 const item={id:'fictional-client-a',name:'Fictional client A'},other={id:'fictional-client-b',name:'Fictional client B'};
 const calls=[],notes=[],draws=[],refreshes=[],pending=[];
 const dialog={open:false,form:null,markup:'',
  set innerHTML(html){this.markup=html;this.form={vals:{},cancel:{},submit:{disabled:false},error:{textContent:''},reportValidity:()=>true}},
  get innerHTML(){return this.markup},
  close(){if(!this.open)return;this.open=false;this.closed();},showModal(){this.open=true},
  addEventListener(name,fn){assert.equal(name,'close');this.closed=fn},
  replaceChildren(){this.form=null;this.markup=''}
 };
 const $=(sel,root)=>{
  if(root===dialog&&sel==='form')return dialog.form;
  if(root===dialog&&sel==='[data-cancel]')return dialog.form.cancel;
  if(root?.submit&&sel==='[type=submit]')return root.submit;
  if(root?.error&&sel==='.sk-error')return root.error;
  throw Error('Unexpected inert selector '+sel);
 };
 const removeProject=()=>{throw Error('Project deletion is not part of this fixture');};
 const removeClient=id=>{calls.push(id);return new Promise((resolve,reject)=>pending.push({resolve,reject}));};
 const FormData=function(f){return Object.entries(f.vals)};
 const run=new Function('dialog','$','removeProject','removeClient','recordDraw','recordRefresh','announce','FormData',
  state+'\n'+esc+'\n'+close+'\n'+dialogSource+'\n'+deleteSource+`
  route='clients';
  function resetView(){${drawReset}if(route==='projects')refreshProjectQueue=()=>recordRefresh();}
  function draw(){recordDraw(route);resetView();}
  return {confirm:item=>deleteRecord('client',item),other:()=>getDialog('Other fictional task','<p>Other fictional task</p>','OK',()=>{}),
   navigate:r=>{route=r;resetView();},pendingClient:()=>clientQueuePending};
  `);
 const actions=run(dialog,$,removeProject,removeClient,r=>draws.push(r),()=>refreshes.push(true),m=>notes.push(m),FormData);
 const submit=form=>form.onsubmit({preventDefault(){}});
 return {...actions,item,otherItem:other,dialog,submit,calls,notes,draws,refreshes,pending};
}
test('current explicit confirmation invokes only the selected client once and preserves normal success',async()=>{
 const f=fixture();f.confirm(f.item);const form=f.dialog.form;
 assert.match(f.dialog.markup,/Fictional client A/);assert.match(f.dialog.markup,/A client linked to a project must be unlinked first/);
 assert.deepEqual(f.calls,[]);const done=f.submit(form);assert.equal(form.submit.disabled,true);assert.deepEqual(f.calls,['fictional-client-a']);
 f.pending[0].resolve();await done;
 assert.equal(f.dialog.open,false);assert.deepEqual(f.draws,['clients']);assert.deepEqual(f.notes,['Deleted client.']);assert.equal(f.calls.length,1);
});
test('cancel before explicit confirmation invokes no client operation',()=>{
 const f=fixture();f.confirm(f.item);f.dialog.form.cancel.onclick();
 assert.equal(f.dialog.open,false);assert.deepEqual(f.calls,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);
});
test('current failed explicit confirmation retains original dialog and requires a deliberate retry',async()=>{
 const f=fixture();f.confirm(f.item);const form=f.dialog.form,first=f.submit(form);
 f.pending[0].reject(Error('Fictional existing unlinked prerequisite failed'));await first;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,form);assert.match(form.error.textContent,/prerequisite failed/);assert.equal(form.submit.disabled,false);
 assert.deepEqual(f.calls,['fictional-client-a']);assert.deepEqual(f.notes,[]);assert.deepEqual(f.draws,[]);
 const retry=f.submit(form);f.pending[1].resolve();await retry;
 assert.deepEqual(f.calls,['fictional-client-a','fictional-client-a']);assert.equal(f.dialog.open,false);assert.deepEqual(f.notes,['Deleted client.']);
});
test('stale explicit confirmation after Cancel refreshes only current Clients list without obsolete notice',async()=>{
 const f=fixture();f.confirm(f.item);const form=f.dialog.form,done=f.submit(form);form.cancel.onclick();
 f.pending[0].resolve();await done;
 assert.deepEqual(f.calls,['fictional-client-a']);assert.deepEqual(f.draws,['clients']);assert.deepEqual(f.notes,[]);assert.equal(f.pendingClient(),false);
});
test('stale confirmation waits until a newer native-shaped modal in Clients closes',async()=>{
 const f=fixture();f.confirm(f.item);const old=f.dialog.form,done=f.submit(old);
 old.cancel.onclick();f.other();const newer=f.dialog.form;newer.vals={note:'Typed unrelated fictional note'};
 f.pending[0].resolve();await done;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Typed unrelated fictional note'});assert.equal(newer.error.textContent,'');
 assert.equal(f.pendingClient(),true);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);assert.deepEqual(f.calls,['fictional-client-a']);
 newer.cancel.onclick();assert.equal(f.pendingClient(),false);assert.deepEqual(f.draws,['clients']);
});
test('deferred Clients refresh is dropped on another worktable',async()=>{
 const f=fixture();f.confirm(f.item);const old=f.dialog.form,done=f.submit(old);old.cancel.onclick();
 f.other();const newer=f.dialog.form;f.pending[0].resolve();await done;assert.equal(f.pendingClient(),true);
 f.navigate('album');newer.cancel.onclick();assert.equal(f.pendingClient(),false);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);
});
test('stale confirmation cannot redraw or announce over another worktable or Projects',async()=>{
 for(const route of ['album','projects','gallery','overview','invites']){
  const f=fixture();f.confirm(f.item);const old=f.dialog.form,done=f.submit(old);old.cancel.onclick();
  f.navigate(route);f.other();const newer=f.dialog.form;newer.vals={note:'Typed fictional current worktable'};
  f.pending[0].resolve();await done;
  assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Typed fictional current worktable'});
  assert.deepEqual(f.draws,[],route);assert.deepEqual(f.notes,[],route);assert.deepEqual(f.refreshes,[],route);
  assert.deepEqual(f.calls,['fictional-client-a']);assert.equal(f.pendingClient(),false);
 }
});
test('older fake rejection is isolated from another current modal',async()=>{
 const f=fixture();f.confirm(f.item);const old=f.dialog.form,done=f.submit(old);old.cancel.onclick();
 f.confirm(f.otherItem);const newer=f.dialog.form;newer.vals={note:'Current fictional modal'};
 f.pending[0].reject(Error('Fictional old failure'));await done;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Current fictional modal'});
 assert.equal(newer.error.textContent,'');assert.equal(old.error.textContent,'Fictional old failure');
 assert.deepEqual(f.calls,['fictional-client-a']);assert.deepEqual(f.draws,[]);assert.deepEqual(f.notes,[]);
});
