import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Actual local dialog/form callbacks with fictional deferred explicit saves.
// No real storage, project data, media, route, API or authorization.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const state=source.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=source.match(/^const formField=.*;$/m)?.[0];
const esc=source.match(/^const e=x=>[^\n]+;/m)?.[0];
function extract(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
assert.ok(state&&field&&esc);
const close=extract("dialog.addEventListener('close',()=>{","\nfunction getDialog");
const dialogSource=extract('function getDialog(title,fields,saveLabel,handle,danger=false){','\nfunction clientForm');
function fixture(){
 const rows=[{id:'fictional-a',title:'Fictional A',stage:'Planning'},{id:'fictional-b',title:'Fictional B',stage:'Planning'}];
 const writes=[],pending=[],notes=[],choices=[],refreshes=[],opens=[];
 const dialog={open:false,form:null,markup:'',closes:0,
  set innerHTML(html){this.markup=html;this.form={dataset:{},vals:{},cancel:{},submit:{disabled:false},error:{textContent:''},reportValidity:()=>true}},
  get innerHTML(){return this.markup},
  close(){if(!this.open)return;this.open=false;this.closes++;this.closed();},
  showModal(){this.open=true;opens.push(this.form)},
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
 const makeContext=()=>({listPhotos:async()=>[]});
 const write=(kind,u,p)=>{writes.push({kind,data:structuredClone(u),expected:p?structuredClone(p):null});return new Promise((resolve,reject)=>pending.push({resolve(){
  const n=rows.findIndex(row=>row.id===u.id);if(n<0)rows.push(structuredClone(u));else rows[n]=structuredClone(u);resolve();
 },reject}));};
 const FormData=function(f){return Object.entries(f.vals)};
 const run=new Function('dialog','$','makeContext','announce','projects','clients','fresh','stages','updateProject','createProject','recordChoice','FormData','recordRefresh',
  state+'\n'+esc+'\n'+field+'\n'+close+'\n'+dialogSource+`
  route='projects';refreshProjectQueue=()=>recordRefresh();
  const choose=id=>{recordChoice(id);sequence++;};
  return {edit:projectForm,other:(handler)=>getDialog("Other fictional dialog","<p>Other task</p>","OK",handler),
    navigate:r=>{route=r;sequence++;},pendingRefresh:()=>projectQueuePending};
  `);
 const actions=run(dialog,$,makeContext,m=>notes.push(m),()=>rows,()=>[],()=> 'fictional-new',['Planning'],(u,p)=>write('edit',u,p),u=>write('create',u),id=>choices.push(id),FormData,()=>refreshes.push(true));
 const submit=(f,vals)=>{f.vals={...vals};return f.onsubmit({preventDefault(){}})};
 return {...actions,rows,writes,pending,notes,choices,refreshes,opens,dialog,submit};
}
test('current project save uses exact existing explicit write, selects project and closes original form',async()=>{
 const f=fixture();await f.edit(f.rows[0]);const form=f.dialog.form,old=f.rows[0];
 const done=f.submit(form,{title:'  Fictional changed A  ',venue:'Fictional garden'});
 assert.equal(form.submit.disabled,true);assert.deepEqual(f.writes,[{kind:'edit',data:{...old,title:'Fictional changed A',venue:'Fictional garden'},expected:old}]);
 f.pending[0].resolve();await done;
 assert.deepEqual(f.choices,['fictional-a']);assert.deepEqual(f.notes,['Project updated.']);assert.equal(f.dialog.open,false);
 assert.equal(f.writes.length,1);assert.deepEqual(f.refreshes,[]);assert.equal(form.submit.disabled,false);
});
test('current save failure retains typed fields, displays original error and allows deliberate retry',async()=>{
 const f=fixture();await f.edit(f.rows[0]);const form=f.dialog.form,vals={title:'Fictional unsaved A',venue:'Fictional unsaved venue'};
 const done=f.submit(form,vals);f.pending[0].reject(Error('Fictional current conflict'));await done;
 assert.equal(f.dialog.form,form);assert.equal(f.dialog.open,true);assert.deepEqual(form.vals,vals);
 assert.equal(form.error.textContent,'Fictional current conflict');assert.equal(form.submit.disabled,false);
 assert.equal(f.writes.length,1);assert.deepEqual(f.choices,[]);assert.deepEqual(f.refreshes,[]);
});
test('successful older save cannot close newer unsaved project dialog or navigate away',async()=>{
 const f=fixture();await f.edit(f.rows[0]);const old=f.dialog.form,done=f.submit(old,{title:'Fictional saved A'});
 old.cancel.onclick();await f.edit(f.rows[1]);const newer=f.dialog.form;newer.vals={title:'Fictional unsaved B',venue:'Fictional B'};
 f.pending[0].resolve();await done;
 assert.equal(f.dialog.form,newer);assert.equal(f.dialog.open,true);assert.equal(newer.dataset.projectEdit,'fictional-b');
 assert.deepEqual(newer.vals,{title:'Fictional unsaved B',venue:'Fictional B'});assert.equal(newer.error.textContent,'');
 assert.deepEqual(f.choices,[]);assert.deepEqual(f.notes,[]);assert.equal(f.writes.length,1);
 assert.equal(f.rows[0].title,'Fictional saved A');assert.equal(f.pendingRefresh(),true);assert.deepEqual(f.refreshes,[]);
 newer.cancel.onclick();assert.equal(f.dialog.open,false);assert.equal(f.pendingRefresh(),false);assert.equal(f.refreshes.length,1);
});
test('successful cancelled save refreshes existing Projects queue once without changing selection',async()=>{
 const f=fixture();await f.edit(f.rows[0]);const old=f.dialog.form,done=f.submit(old,{title:'Fictional saved A'});
 old.cancel.onclick();f.pending[0].resolve();await done;
 assert.equal(f.dialog.open,false);assert.deepEqual(f.choices,[]);assert.deepEqual(f.notes,[]);
 assert.equal(f.writes.length,1);assert.equal(f.refreshes.length,1);assert.equal(f.pendingRefresh(),false);
});
test('stale success after viewing another project does not navigate or redraw that worktable',async()=>{
 const f=fixture();await f.edit(f.rows[0]);const old=f.dialog.form,done=f.submit(old,{title:'Fictional saved A'});
 f.navigate('overview');f.pending[0].resolve();await done;
 assert.equal(f.dialog.open,false);assert.deepEqual(f.choices,[]);assert.deepEqual(f.refreshes,[]);assert.deepEqual(f.notes,[]);
 assert.equal(f.writes.length,1);assert.equal(f.rows[0].title,'Fictional saved A');
});
test('older rejected save does not change newer dialog fields, error or visibility',async()=>{
 const f=fixture();await f.edit(f.rows[0]);const old=f.dialog.form,done=f.submit(old,{title:'Fictional unsaved A'});
 old.cancel.onclick();await f.edit(f.rows[1]);const newer=f.dialog.form;newer.vals={title:'Fictional newer B'};
 f.pending[0].reject(Error('Fictional stale error'));await done;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{title:'Fictional newer B'});
 assert.equal(newer.error.textContent,'');assert.equal(old.error.textContent,'Fictional stale error');
 assert.deepEqual(f.notes,[]);assert.deepEqual(f.choices,[]);assert.deepEqual(f.refreshes,[]);assert.equal(f.writes.length,1);
});
test('stale new-project explicit save is retained without closing a different current dialog',async()=>{
 const f=fixture();await f.edit();const old=f.dialog.form,done=f.submit(old,{title:'Fictional new saved'});
 old.cancel.onclick();f.other(()=>{});const newer=f.dialog.form;
 f.pending[0].resolve();await done;
 assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.equal(f.rows.at(-1).id,'fictional-new');
 assert.deepEqual(f.writes.map(w=>w.kind),['create']);assert.deepEqual(f.choices,[]);assert.equal(f.pendingRefresh(),true);
});
test('generic completion closes its original current dialog but never a newer dialog',async()=>{
 const f=fixture();let finish,handled=0;f.other(()=>new Promise(resolve=>{handled++;finish=resolve}));const first=f.dialog.form;
 const pending=f.submit(first,{});first.cancel.onclick();f.other(()=>{handled++;});const newer=f.dialog.form;
 finish();await pending;assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,newer);assert.equal(handled,1);
 await f.submit(newer,{});assert.equal(f.dialog.open,false);assert.equal(handled,2);assert.deepEqual(f.writes,[]);
});
