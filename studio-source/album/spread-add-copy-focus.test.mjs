import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spread,clone,activePages} from './model.mjs';

// Existing ordinary Add/Duplicate control branches on blank fictional
// working spreads. No actual storage, proof/media, print, export or route.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
function extract(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'existing Album control anchors');
 return source.slice(a,b);
}
const add=extract("else if(act==='add')"," else if(act==='save-layout')");
const copy=extract("else if(act==='copy')"," else if(act==='up'||act==='down')");
const browse=extract('function browse(i)',' function changed()');
function fixture(act,focused){
 const original={...spread(),id:'fictional-a',title:'Fictional caption',mode:'panorama'},following={...spread(),id:'fictional-b'};
 const state={spreads:[original,following],proofs:[{id:'fictional-frozen',snapshot:{title:'Unchanged proof'}}]};
 const before=clone(state),document={activeElement:null},outside={id:'outside'};
 let controls={},calls=[],draws=[],writes=[];
 const make=id=>({id,disabled:false,focus(options){assert.equal(this.disabled,false);document.activeElement=this;calls.push({id,options})}});
 const replace=()=>{
  if(Object.values(controls).includes(document.activeElement))document.activeElement=null;
  controls={add:make('add'),copy:make('copy')};
 };
 replace();
 const el=controls[act];document.activeElement=focused?el:outside;
 const host={querySelector(selector){
  assert.ok(selector.endsWith(':not(:disabled)'));
  const id=selector.match(/data-act="([^"]+)"/)?.[1];
  return controls[id]&&!controls[id].disabled?controls[id]:null;
 }};
 const run=Function('state','act','el','document','host','spread','clone','activePages','replace','draws','persist',
  "let cur=0,side='panorama',which=0;const s=state.spreads[cur],draw=()=>{draws.push({cur,side,which});replace()};"+browse+
  "if(false){}"+add+copy+"return {cur,side,which};");
 const selected=run(state,act,el,document,host,spread,clone,activePages,replace,draws,()=>writes.push(clone(state)));
 return {state,before,selected,draws,writes,calls,focus:document.activeElement?.id??null,original,following};
}
for(const act of ['add','copy'])for(const focused of [true,false]){
 test('ordinary '+act+' spread '+(focused?'restores its own keyboard focus':'preserves unrelated focus'),()=>{
  const f=fixture(act,focused),s=f.state.spreads,inserted=s[1];
  assert.equal(s.length,3);assert.equal(s[0],f.original);assert.equal(s[2],f.following);
  assert.deepEqual(s[0],f.before.spreads[0]);assert.deepEqual(s[2],f.before.spreads[1]);
  assert.equal(typeof inserted.id,'string');assert.ok(inserted.id&&!f.before.spreads.some(row=>row.id===inserted.id));
  if(act==='add'){
   const blank=spread();assert.deepEqual({...inserted,id:'fictional-id'},{...blank,id:'fictional-id'});
  }else{
   assert.deepEqual(inserted,{...f.before.spreads[0],id:inserted.id,title:'Fictional caption · copy'});
   assert.notEqual(inserted.panorama,f.original.panorama);
  }
  const selected={cur:1,side:act==='copy'?'panorama':'left',which:0};
  assert.deepEqual(f.selected,selected);assert.deepEqual(f.draws,[selected]);
  assert.deepEqual(f.writes,[f.state]);assert.deepEqual(f.state.proofs,f.before.proofs);
  assert.equal(f.focus,focused?act:'outside');
  assert.deepEqual(f.calls,focused?[{id:act,options:{preventScroll:true}}]:[]);
 });
}
