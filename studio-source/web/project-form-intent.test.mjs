import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing local project dialog presentation, with fictional deferred cover
// results and inert dialog DOM only. Never submit, open media or use storage.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const state=source.match(/^let cleanup=null,sequence=0,[^\n]+;/m)?.[0];
const field=source.match(/^const formField=.*;$/m)?.[0];
function extract(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,'existing local editor anchors');return source.slice(a,b);}
assert.ok(state&&field);
const getDialog=extract('function getDialog(title,fields,saveLabel,handle,danger=false){','\nasync function projectForm');
const projectForm=extract('async function projectForm(p){','\nfunction clientForm');
function fixture(){
 const rows=[{id:'fictional-a',title:'Fictional A',stage:'Planning'},{id:'fictional-b',title:'Fictional B',stage:'Planning'}];
 const pending=[],reads=[],notes=[],opened=[],writes=[];
 const list=()=>rows;
 const makeContext=p=>({listPhotos:()=>new Promise((resolve,reject)=>{reads.push(p.id);pending.push({id:p.id,resolve,reject});})});
 const announce=m=>notes.push(m);
 const failWrite=(...args)=>{writes.push(args);assert.fail('No data write or project selection in this fixture.');};
 const dialog={open:false,form:null,markup:'',set innerHTML(html){
  this.markup=html;this.form={dataset:{},cancel:{},submit:{},error:{textContent:''}};
 },get innerHTML(){return this.markup;},close(){this.open=false;},showModal(){this.open=true;opened.push({form:this.form,markup:this.markup});}};
 const $=(sel,root)=>{
  if(root===dialog&&sel==='form')return dialog.form;
  if(root===dialog&&sel==='[data-cancel]')return dialog.form.cancel;
  if(root===dialog.form&&sel==='[type=submit]')return dialog.form.submit;
  if(root===dialog.form&&sel==='.sk-error')return dialog.form.error;
  throw Error('Unexpected inert selector '+sel);
 };
 const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const run=new Function('dialog','$','e','makeContext','announce','projects','clients','fresh','stages','updateProject','createProject','choose',
  state+'\n'+field+'\n'+getDialog+'\n'+projectForm+
  '\nreturn {edit:projectForm,navigate:()=>sequence++,other:()=>getDialog("Other fictional dialog","<p>Other task</p>","OK",()=>{})};');
 const actions=run(dialog,$,e,makeContext,announce,list,()=>[],()=> 'fictional-new',['Planning'],failWrite,failWrite,failWrite);
 return {...actions,rows,pending,reads,notes,opened,writes,dialog,
  latestId:()=>opened.at(-1)?.form.dataset.projectEdit,
  assertNoWrites:()=>assert.deepEqual(writes,[])};
}
test('latest explicit project edit wins when earlier cover results settle later',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]),b=f.edit(f.rows[1]);
 f.pending[1].resolve([]);await b;assert.equal(f.latestId(),'fictional-b');
 f.pending[0].resolve([]);await a;
 assert.deepEqual(f.opened.map(x=>x.form.dataset.projectEdit),['fictional-b']);
 assert.match(f.dialog.markup,/Fictional B/);assert.deepEqual(f.reads,['fictional-a','fictional-b']);f.assertNoWrites();
});
test('navigation prevents a late edit dialog and a stale cover failure notice',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]);f.navigate();f.pending[0].reject(Error('fictional delayed failure'));await a;
 assert.equal(f.opened.length,0);assert.deepEqual(f.notes,[]);assert.deepEqual(f.reads,['fictional-a']);f.assertNoWrites();
});
test('opening and closing an unrelated dialog invalidates earlier pending project edit',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]);f.other();f.dialog.close();
 f.pending[0].resolve([]);await a;
 assert.equal(f.opened.length,1);assert.match(f.opened[0].markup,/Other fictional dialog/);assert.equal(f.dialog.open,false);f.assertNoWrites();
});
test('new project dialog supersedes pending existing edit without another cover read',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]);await f.edit();assert.match(f.dialog.markup,/New project/);
 f.pending[0].resolve([]);await a;
 assert.equal(f.opened.length,1);assert.match(f.dialog.markup,/New project/);assert.deepEqual(f.reads,['fictional-a']);f.assertNoWrites();
});
test('current cover failure still opens the same project with existing recovery notice',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]);f.pending[0].reject(Error('fictional current failure'));await a;
 assert.equal(f.latestId(),'fictional-a');assert.deepEqual(f.notes,['Proof covers are unavailable. Other project details can still be edited.']);
 assert.match(f.dialog.markup,/Studio illustration \(default\)/);f.assertNoWrites();
});
test('stale failed cover request cannot overwrite or announce over newer successful edit',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]),b=f.edit(f.rows[1]);f.pending[1].resolve([]);await b;
 f.pending[0].reject(Error('fictional old failure'));await a;
 assert.equal(f.opened.length,1);assert.equal(f.latestId(),'fictional-b');assert.deepEqual(f.notes,[]);f.assertNoWrites();
});
test('current successful read still reopens the latest saved values and exact project',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]);f.rows[0]={...f.rows[0],title:'Fictional latest saved title'};
 f.pending[0].resolve([{id:'fictional-cover',name:'Fictional cover'}]);await a;
 assert.equal(f.latestId(),'fictional-a');assert.match(f.dialog.markup,/Fictional latest saved title/);
 assert.match(f.dialog.markup,/Fictional cover/);assert.deepEqual(f.notes,[]);f.assertNoWrites();
});
test('current deleted project retains existing no-longer-available notice',async()=>{
 const f=fixture(),a=f.edit(f.rows[0]);f.rows.shift();f.pending[0].resolve([]);await a;
 assert.equal(f.opened.length,0);assert.deepEqual(f.notes,['This project is no longer available.']);f.assertNoWrites();
});
