import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Execute the actual local client form and existing directory mutation against
// fictional in-memory records. No browser storage, server, real records or media.
const app=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const store=readFileSync(new URL('./store.js',import.meta.url),'utf8');
const state=app.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=app.match(/^const formField=.*;$/m)?.[0];
const esc=app.match(/^const e=x=>[^\n]+;/m)?.[0];
function extract(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)}
assert.ok(state&&field&&esc);
const close=extract(app,"dialog.addEventListener('close',()=>{","\nfunction getDialog");
const dialogSource=extract(app,'function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm');
const formSource=extract(app,'function clientForm(c){','\nfunction deleteRecord');
const updateSource=extract(store,'export function updateClient','\nexport function removeClient').replace('export ','');
function fixture(){
 const a={id:'fictional-client-a',name:'Fictional A',email:'',phone:'',note:'Original note'};
 const b={id:'fictional-client-b',name:'Fictional B',email:'',phone:'',note:'Independent note'};
 let rows=[a,b];const writes=[],notes=[],draws=[];
 const clients=()=>structuredClone(rows);
 const updateClient=new Function('directoryWrite','clients','write',updateSource+';return updateClient')(
  fn=>Promise.resolve().then(fn),clients,(key,values)=>{assert.equal(key,'clients');rows=structuredClone(values);writes.push(structuredClone(values))});
 const dialog={open:false,form:null,markup:'',
  set innerHTML(html){this.markup=html;this.form={dataset:{},vals:{},cancel:{},submit:{disabled:false},error:{textContent:''},reportValidity:()=>true}},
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
 let next=0;
 const FormData=function(f){return Object.entries(f.vals)};
 const run=new Function('dialog','$','clients','fresh','updateClient','draw','announce','FormData',
  state+'\n'+esc+'\n'+field+'\n'+close+'\n'+dialogSource+'\n'+formSource+'\nreturn clientForm;');
 const edit=run(dialog,$,clients,()=> 'fictional-new-'+(++next),updateClient,()=>draws.push(true),m=>notes.push(m),FormData);
 const submit=(f,vals)=>{f.vals={...vals};return f.onsubmit({preventDefault(){}})};
 return {a,b,edit,submit,dialog,writes,notes,draws,rows:clients,replace:next=>{rows=structuredClone(next)},updateClient};
}
test('current edit preserves identity and unrelated client and closes only after save',async()=>{
 const f=fixture();f.edit(f.a);const form=f.dialog.form;
 await f.submit(form,{name:' Fictional renamed ',email:'',phone:'',note:'Edited note'});
 assert.deepEqual(f.rows(),[{...f.a,name:'Fictional renamed',note:'Edited note'},f.b]);
 assert.equal(f.writes.length,1);assert.equal(f.dialog.open,false);assert.deepEqual(f.notes,['Client updated.']);
});
test('stale edit retains newer note, typed values and a deliberate conflict recovery message',async()=>{
 const f=fixture();f.edit(f.a);const form=f.dialog.form;
 const newer={...f.a,note:'Newer tab note'};f.replace([newer,f.b]);const vals={name:'Typed stale rename',email:'',phone:'',note:'Original note'};
 await f.submit(form,vals);
 assert.deepEqual(f.rows(),[newer,f.b]);assert.equal(f.writes.length,0);assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,form);
 assert.deepEqual(form.vals,vals);assert.match(form.error.textContent,/changed in another tab.*not saved.*reopen Edit client/);assert.equal(form.submit.disabled,false);
 assert.deepEqual(f.notes,[]);assert.deepEqual(f.draws,[]);
 form.cancel.onclick();f.edit(f.rows()[0]);await f.submit(f.dialog.form,{name:'Typed stale rename',email:'',phone:'',note:'Newer tab note'});
 assert.deepEqual(f.rows(),[{...newer,name:'Typed stale rename'},f.b]);assert.equal(f.writes.length,1);
});
test('client deleted after opening cannot resurrect via stale edit',async()=>{
 const f=fixture();f.edit(f.a);const form=f.dialog.form;f.replace([f.b]);const vals={name:'Typed unsaved name',email:'',phone:'',note:'Typed unsaved note'};
 await f.submit(form,vals);
 assert.deepEqual(f.rows(),[f.b]);assert.equal(f.writes.length,0);assert.equal(f.dialog.open,true);assert.equal(f.dialog.form,form);
 assert.deepEqual(form.vals,vals);assert.match(form.error.textContent,/no longer available.*not saved/);assert.equal(form.submit.disabled,false);
 assert.deepEqual(f.notes,[]);
});
test('stale visible card reopens with current saved values, not obsolete values',async()=>{
 const f=fixture();const newer={...f.a,note:'Current saved note'};f.replace([newer,f.b]);f.edit(f.a);
 assert.match(f.dialog.markup,/Current saved note/);assert.doesNotMatch(f.dialog.markup,/Original note/);
 await f.submit(f.dialog.form,{name:'Fictional A',email:'',phone:'',note:'Current saved note'});
 assert.deepEqual(f.rows(),[newer,f.b]);assert.equal(f.writes.length,1);
});
test('already deleted visible card cannot open stale editable form',()=>{
 const f=fixture();f.replace([f.b]);f.edit(f.a);
 assert.equal(f.dialog.open,false);assert.equal(f.writes.length,0);assert.deepEqual(f.notes,['This client is no longer available.']);
});
test('new client retains existing creation and collision semantics',async()=>{
 const f=fixture();f.edit();const form=f.dialog.form;
 await f.submit(form,{name:'Fictional new client',email:'',phone:'',note:'New note'});
 assert.deepEqual(f.rows(),[f.a,f.b,{name:'Fictional new client',email:'',phone:'',note:'New note',id:'fictional-new-1'}]);
 assert.equal(f.dialog.open,false);assert.equal(f.writes.length,1);assert.deepEqual(f.notes,['Client created in this browser.']);
 // No expected baseline is the existing upsert contract, including retries.
 await f.updateClient({...f.rows().at(-1),note:'Explicit same-ID retry'});
 assert.equal(f.rows().length,3);assert.equal(f.rows().at(-1).note,'Explicit same-ID retry');assert.equal(f.writes.length,2);
});
test('unrelated client changes do not cause false conflict on unchanged expected row',async()=>{
 const f=fixture();f.edit(f.a);const newerB={...f.b,note:'Independent updated note'};f.replace([f.a,newerB]);
 await f.submit(f.dialog.form,{name:'Fictional A',email:'',phone:'',note:'Changed A'});
 assert.deepEqual(f.rows(),[{...f.a,note:'Changed A'},newerB]);assert.equal(f.writes.length,1);assert.equal(f.dialog.open,false);
});
