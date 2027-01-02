import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing Projects list redraw paths only. Fictional in-memory metadata and
// inert focus elements; no actual storage, records, delete, routes or authority.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const records=source.slice(source.indexOf('function records(kind){'),source.indexOf('const loaders='));
assert.ok(records.startsWith('function records(kind){'));
const extract=(a,b)=>{const i=records.indexOf(a),j=records.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return records.slice(i,j)};
const empty=extract(' if(!all.length){',' function render(');
const filters=extract(' function applyFilters(){','\n refreshProjectQueue=()=>');
const refresh=extract(' refreshProjectQueue=()=>{','\n filters.onsubmit=');
function fixture(focusKind,{initialEmpty=false}={}){
 const outside={id:'outside'},body={id:'body'};
 const document={activeElement:outside};
 const element=(id,contained=[])=>({id,isConnected:true,contains:el=>contained.includes(el),focus(options){if(!this.isConnected)return;this.focusOptions=options;document.activeElement=this}});
 const oldNew=element('old-new'),newNew=element('new-new'),query=element('query'),stage=element('stage'),reset=element('reset');
 const row=element('row');row.dataset={project:'fictional'};
 const action=element('action');action.closest=()=>row;action.hasAttribute=name=>name==='data-edit';row.querySelector=()=>action;
 const grid=element('grid',[action]);grid.children=[row];
 const form=element('form',[query,stage,reset]);
 const main={};let newButton=oldNew,draws=0,rows=initialEmpty?[]:[{id:'fictional'}];
 document.activeElement=({new:oldNew,query,stage,reset,action,outside})[focusKind];
 const $=(selector,parent)=>{assert.equal(parent,main);assert.equal(selector,'[data-new]');return newButton};
 const draw=()=>{draws++;for(const el of [oldNew,query,stage,reset,action])el.isConnected=false;newButton=newNew;if(!document.activeElement.isConnected&&document.activeElement!==outside)document.activeElement=body};
 const run=Function('document','main','grid','filters','query','stage','$','draw','projects',
  "let refreshProjectQueue=null;function init(){const all=[];const isP=true,kind='projects';"+empty+"}\n"+filters+"\n"+refresh+"\nreturn {initial:()=>{init();refreshProjectQueue()},later:()=>refreshProjectQueue()};");
 const f=run(document,main,grid,form,query,stage,$,draw,()=>rows);
 return {document,newNew,outside,draws:()=>draws,transition:()=>{rows=initialEmpty?[{id:'fictional'}]:[];initialEmpty?f.initial():f.later()}};
}
test('empty Projects becoming populated keeps focus on replacement New project',()=>{
 const f=fixture('new',{initialEmpty:true});f.transition();assert.equal(f.draws(),1);assert.equal(f.document.activeElement,f.newNew);assert.deepEqual(f.newNew.focusOptions,{preventScroll:true});
});
test('last project disappearing preserves keyboard focus on replacement New project for result row or filter controls',()=>{
 for(const name of ['action','query','stage','reset','new']){
  const f=fixture(name);f.transition();assert.equal(f.draws(),1,name);assert.equal(f.document.activeElement,f.newNew,name);
 }
});
test('empty transitions do not steal focus from unrelated navigation',()=>{
 for(const initialEmpty of [true,false]){const f=fixture('outside',{initialEmpty});f.transition();assert.equal(f.document.activeElement,f.outside);}
});
