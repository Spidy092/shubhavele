import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Actual ordinary local project confirmation, picker and draw callbacks against
// inert DOM/cleanup and fake deferred results. No actual deletion, storage,
// records, media, authority, routes, server or API.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const state=source.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const esc=source.match(/^const e=x=>[^\n]+;/m)?.[0];
function extract(a,b){const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start,a);return source.slice(start,end)}
assert.ok(state&&esc);
const projectSource=extract('function project(list){','\nlet cleanup');
const closeSource=extract("dialog.addEventListener('close',()=>{","\nfunction getDialog");
const dialogSource=extract('function getDialog(title','\nasync function projectForm');
const deleteSource=extract('function deleteRecord(kind,item){','\nfunction briefDesk');
const drawSource=extract(source.includes('function syncProjectPicker(ps,p){')?'function syncProjectPicker(ps,p){':'async function draw(){','\npick.onchange');
const drawReset=extract('async function draw(){','if(typeof cleanup').slice('async function draw(){'.length);
function fixture({pinned='fictional-b',onlyA=false}={}){
 const a={id:'fictional-a',title:'Fictional A'},b={id:'fictional-b',title:'Fictional B'};
 let rows=onlyA?[a]:[a,b];
 const calls=[],notes=[],cleanupCalls=[],mounts=[],pins=[],directories=[],queueRefreshes=[],pending=[];
 const dialog={open:false,form:null,markup:'',
  set innerHTML(html){this.markup=html;this.form={vals:{},cancel:{},submit:{disabled:false},error:{textContent:''},reportValidity:()=>true}},
  get innerHTML(){return this.markup},showModal(){this.open=true},close(){if(!this.open)return;this.open=false;this.closed()},
  addEventListener(name,fn){assert.equal(name,'close');this.closed=fn},replaceChildren(){this.form=null;this.markup=''}
 };
 const $=(sel,root)=>{
  if(root===dialog&&sel==='form')return dialog.form;
  if(root===dialog&&sel==='[data-cancel]')return dialog.form.cancel;
  if(root?.submit&&sel==='[type=submit]')return root.submit;
  if(root?.error&&sel==='.sk-error')return root.error;
  throw Error('Unexpected inert selector '+sel);
 };
 function Option(text,value){this.text=text;this.value=value;this.disabled=false}
 const pick={value:pinned,disabled:false,list:rows.map(r=>new Option(r.title,r.id)),replacements:0,replaceChildren(...options){this.replacements++;this.list=options},prepend(option){this.list.unshift(option)}};
 const workingNode={text:'Current fictional worktable edits'};
 const main={replaceCount:0,node:workingNode,content:'Current fictional mounted worktable',
  replaceChildren(){this.replaceCount++;this.content='';this.node=null},
  append(host){this.content='Mounted replacement';this.node=host},
  set innerHTML(v){this.content=v;this.node=null},get innerHTML(){return this.content}
 };
 const document={querySelectorAll:()=>[],title:'',createElement:()=>({innerHTML:''})};
 const location={hash:'#projects'},labels={overview:'Overview',album:'Album',gallery:'Gallery',invites:'Invitations',projects:'Projects',clients:'Clients'};
 const removeProject=id=>{calls.push(id);return new Promise((resolve,reject)=>pending.push({resolve(){rows=rows.filter(row=>row.id!==id);resolve()},reject}))};
 const fail=()=>{throw Error('Unexpected unrelated operation')};
 const FormData=function(f){return Object.entries(f.vals)};
 const run=new Function('dialog','$','projects','getActive','recordPin','removeProject','removeClient','announce','FormData','pick','Option','main','document','location','labels','recordDirectory','recordQueueRefresh','makeContext','loaders','overview','projectForm','recordCleanup',
  state+'\n'+esc+'\n'+projectSource+'\n'+closeSource+'\n'+dialogSource+'\n'+deleteSource+'\n'+drawSource+`
  let tabProject=${JSON.stringify(pinned)};
  function pinProject(id){tabProject=id;recordPin(id)}
  function records(r){recordDirectory(r);if(r==='projects')refreshProjectQueue=()=>recordQueueRefresh();}
  route='projects';
  return {confirm:item=>deleteRecord('project',item),other:()=>getDialog('Other fictional task','<p>Other</p>','OK',()=>{}),
   navigate:(r,p=tabProject)=>{route=r;location.hash='#'+r;tabProject=p;${drawReset}if(r==='projects')refreshProjectQueue=()=>recordQueueRefresh();if(!['projects','clients'].includes(r))cleanup=()=>recordCleanup();},
   pin:()=>tabProject,pendingClient:()=>clientQueuePending,pendingProject:()=>projectQueuePending};
  `);
 const fakeMount=async(host,p)=>{mounts.push(p.id);return ()=>{}};
 const actions=run(dialog,$,()=>rows,()=>rows[0]?.id,id=>pins.push(id),removeProject,fail,m=>notes.push(m),FormData,pick,Option,main,document,location,labels,r=>directories.push(r),()=>queueRefreshes.push(true),p=>p,{album:async()=>fakeMount,gallery:async()=>fakeMount,invites:async()=>fakeMount},(p)=>mounts.push(p.id),fail,()=>cleanupCalls.push(true));
 const submit=form=>form.onsubmit({preventDefault(){}});
 const settle=async (index,done)=>{pending[index].resolve();await done;await Promise.resolve();await Promise.resolve()};
 return {...actions,a,b,calls,notes,cleanupCalls,mounts,pins,directories,queueRefreshes,pending,dialog,pick,main,workingNode,submit,settle,rows:()=>rows};
}
const pickerRows=f=>f.pick.list.map(({text,value,disabled})=>[text,value,disabled]);
test('current ordinary explicit project confirmation still removes exact selected ID once and redraws',async()=>{
 const f=fixture();f.confirm(f.a);const form=f.dialog.form;
 assert.match(f.dialog.markup,/permanently removes this project’s local proofs, album versions, saved cards and settings/);
 assert.deepEqual(f.calls,[]);const done=f.submit(form);assert.equal(form.submit.disabled,true);
 assert.deepEqual(f.calls,['fictional-a']);await f.settle(0,done);
 assert.equal(f.dialog.open,false);assert.deepEqual(f.notes,['Deleted project.']);assert.deepEqual(f.directories,['projects']);
 assert.equal(f.main.replaceCount,1);assert.deepEqual(pickerRows(f),[['Fictional B','fictional-b',false]]);assert.equal(f.pick.value,'fictional-b');assert.equal(f.pin(),'fictional-b');assert.deepEqual(f.pins,[]);
});
test('cancel before explicit confirmation never invokes the fake project removal',()=>{
 const f=fixture();f.confirm(f.a);f.dialog.form.cancel.onclick();
 assert.equal(f.dialog.open,false);assert.deepEqual(f.calls,[]);assert.deepEqual(f.notes,[]);assert.equal(f.main.replaceCount,0);
});
test('current failure stays on original confirmation, retry is explicit',async()=>{
 const f=fixture();f.confirm(f.a);const form=f.dialog.form,first=f.submit(form);f.pending[0].reject(Error('Fictional current failure'));await first;
 assert.equal(f.dialog.form,form);assert.equal(f.dialog.open,true);assert.equal(form.error.textContent,'Fictional current failure');assert.equal(form.submit.disabled,false);
 assert.deepEqual(f.calls,['fictional-a']);assert.deepEqual(f.notes,[]);assert.equal(f.main.replaceCount,0);
 const retry=f.submit(form);await f.settle(1,retry);assert.deepEqual(f.calls,['fictional-a','fictional-a']);assert.equal(f.dialog.open,false);assert.deepEqual(f.notes,['Deleted project.']);
});
test('stale non-active project completion preserves unrelated mounted worktable and updates passive picker only',async()=>{
 const f=fixture();f.confirm(f.a);const form=f.dialog.form,done=f.submit(form);form.cancel.onclick();
 f.navigate('album','fictional-b');f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional typed modal'};
 await f.settle(0,done);
 assert.deepEqual(f.calls,['fictional-a']);assert.equal(f.dialog.form,newer);assert.equal(f.dialog.open,true);assert.deepEqual(newer.vals,{note:'Current fictional typed modal'});
 assert.equal(f.main.node,f.workingNode);assert.equal(f.main.replaceCount,0);assert.deepEqual(f.cleanupCalls,[]);assert.deepEqual(f.mounts,[]);assert.deepEqual(f.notes,[]);
 assert.equal(f.pick.replacements,1);assert.deepEqual(pickerRows(f),[['Fictional B','fictional-b',false]]);assert.equal(f.pick.value,'fictional-b');assert.equal(f.pin(),'fictional-b');assert.deepEqual(f.pins,[]);
});
test('stale completion for active pinned removed project retains exact existing missing-project fallback and cleanup',async()=>{
 const f=fixture({pinned:'fictional-a'});f.confirm(f.a);const form=f.dialog.form,done=f.submit(form);form.cancel.onclick();f.navigate('album','fictional-a');
 await f.settle(0,done);
 assert.deepEqual(f.calls,['fictional-a']);assert.equal(f.main.replaceCount,1);assert.deepEqual(f.cleanupCalls,[true]);assert.deepEqual(f.mounts,[]);
 assert.match(f.main.innerHTML,/This project is no longer available/);assert.match(f.main.innerHTML,/This tab did not open another project automatically/);
 assert.deepEqual(pickerRows(f),[['Choose a project','',true],['Fictional B','fictional-b',false]]);assert.equal(f.pick.disabled,false);assert.equal(f.pick.value,'');assert.equal(f.pin(),'fictional-a');assert.deepEqual(f.pins,[]);assert.deepEqual(f.notes,['Deleted project.']);
});
test('stale last pinned project completion retains disabled empty-picker fallback, no automatic selection',async()=>{
 const f=fixture({pinned:'fictional-a',onlyA:true});f.confirm(f.a);const form=f.dialog.form,done=f.submit(form);form.cancel.onclick();f.navigate('album','fictional-a');
 await f.settle(0,done);
 assert.deepEqual(f.calls,['fictional-a']);assert.equal(f.main.replaceCount,1);assert.deepEqual(f.cleanupCalls,[true]);assert.match(f.main.innerHTML,/This project is no longer available/);
 assert.deepEqual(pickerRows(f),[['No project','',false]]);assert.equal(f.pick.disabled,true);assert.equal(f.pick.value,'');assert.equal(f.pin(),'fictional-a');assert.deepEqual(f.pins,[]);
});
test('stale nonactive completion on Projects refreshes existing queue and picker without full redraw or notice',async()=>{
 const f=fixture();f.confirm(f.a);const form=f.dialog.form,done=f.submit(form);form.cancel.onclick();f.navigate('projects');
 await f.settle(0,done);
 assert.deepEqual(f.queueRefreshes,[true]);assert.deepEqual(f.directories,[]);assert.equal(f.main.replaceCount,0);assert.deepEqual(f.notes,[]);
 assert.deepEqual(pickerRows(f),[['Fictional B','fictional-b',false]]);assert.equal(f.pick.value,'fictional-b');
});
test('stale project completion on Projects while a newer modal is open defers existing queue and updates picker without closing',async()=>{
 const f=fixture({pinned:'fictional-a'});f.confirm(f.a);const old=f.dialog.form,done=f.submit(old);old.cancel.onclick();
 f.navigate('projects','fictional-a');f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional task'};
 await f.settle(0,done);
 assert.equal(f.dialog.form,newer);assert.equal(f.dialog.open,true);assert.deepEqual(newer.vals,{note:'Current fictional task'});
 assert.equal(f.pendingProject(),true);assert.deepEqual(f.queueRefreshes,[]);assert.equal(f.main.replaceCount,0);assert.deepEqual(f.notes,[]);
 assert.deepEqual(pickerRows(f),[['Choose a project','',true],['Fictional B','fictional-b',false]]);assert.equal(f.pick.value,'');assert.equal(f.pin(),'fictional-a');
 newer.cancel.onclick();assert.equal(f.pendingProject(),false);assert.deepEqual(f.queueRefreshes,[true]);
});
test('stale project completion on Clients refreshes existing linked-count presentation only after current modal closes',async()=>{
 const f=fixture();f.confirm(f.a);const old=f.dialog.form,done=f.submit(old);old.cancel.onclick();
 f.navigate('clients');f.other();const newer=f.dialog.form;newer.vals={note:'Current fictional client note'};
 await f.settle(0,done);
 assert.equal(f.dialog.form,newer);assert.deepEqual(newer.vals,{note:'Current fictional client note'});assert.equal(f.pendingClient(),true);
 assert.deepEqual(f.directories,[]);assert.equal(f.main.replaceCount,0);assert.deepEqual(f.notes,[]);assert.deepEqual(pickerRows(f),[['Fictional B','fictional-b',false]]);
 newer.cancel.onclick();assert.equal(f.pendingClient(),false);assert.deepEqual(f.directories,['clients']);assert.equal(f.main.replaceCount,1);
});
test('stale project failure remains isolated from newer current modal with no picker or worktable changes',async()=>{
 const f=fixture();f.confirm(f.a);const old=f.dialog.form,done=f.submit(old);old.cancel.onclick();f.navigate('album');f.other();
 const newer=f.dialog.form;newer.vals={note:'Current fictional task'};f.pending[0].reject(Error('Fictional stale failure'));await done;
 assert.equal(f.dialog.form,newer);assert.equal(newer.error.textContent,'');assert.equal(old.error.textContent,'Fictional stale failure');
 assert.deepEqual(newer.vals,{note:'Current fictional task'});assert.equal(f.pick.replacements,0);assert.equal(f.main.replaceCount,0);assert.deepEqual(f.notes,[]);
});
