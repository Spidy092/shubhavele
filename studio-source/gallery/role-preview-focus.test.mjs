import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing local preview role controls, ordinary state and inert DOM redraw.
// No actual roles, grants, selection writes, photos, storage or network.
const source=readFileSync(new URL('./index.mjs',import.meta.url),'utf8');
function take(a,b){const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start,a);return source.slice(start,end)}
const helper=take(' function redrawKeepingFocus(control,selector,fallback){',' function turnPage(');
const roleSource=take(' function roleButton(r,label){',' function draw(){');
const choices=[['studio','Photographer'],['family','Family'],['couple','Couple']];
function fixture(chosen,focused){
 const body={id:'body'},outside={id:'outside'},document={activeElement:null},focusCalls=[];
 let draws=0,buttons=[];
 const btn=(label,onclick,cls,attrs)=>({label,onclick,cls,attrs,disabled:false,
  focus(options){document.activeElement=this;focusCalls.push(options)}});
 const root={querySelector(selector){const m=selector.match(/^\[data-gallery-role="([^"]+)"\]$/);assert.ok(m);return buttons.find(b=>b.attrs['data-gallery-role']===m[1])}};
 const build=Function('document','root','btn','choices','chosen','focused','body','outside','setButtons','getButtons','recordDraw',
  "let role=chosen==='studio'?'family':'studio',group='Fictional ceremony',filter='unpicked',page=3,compare=['fictional-a','fictional-b'],lastStatus='Fictional previous status';"+
  helper+roleSource+
  "function draw(){recordDraw();if(getButtons().includes(document.activeElement))document.activeElement=body;setButtons(choices.map(([r,l])=>roleButton(r,l)));}"+
  "setButtons(choices.map(([r,l])=>roleButton(r,l)));const old=getButtons().find(b=>b.label===choices.find(([r])=>r===chosen)[1]);document.activeElement=focused?old:outside;old.onclick({currentTarget:old});return {role,group,filter,page,compare,lastStatus,old};");
 const setters=v=>{buttons=v},get=()=>buttons;
 const result=build(document,root,btn,choices,chosen,focused,body,outside,setters,get,()=>draws++);
 const selected=buttons.find(b=>b.label===choices.find(([r])=>r===chosen)[1]);
 return {...result,selected,active:document.activeElement,outside,draws,focusCalls,buttons};
}
for(const [role,label] of choices)for(const focused of [true,false]){
 test(label+' local role preview preserves '+(focused?'its keyboard focus':'unrelated focus')+' during the existing redraw',()=>{
  const f=fixture(role,focused);
  assert.equal(f.role,role);assert.equal(f.group,'Fictional ceremony');assert.equal(f.filter,'');assert.equal(f.page,1);
  assert.deepEqual(f.compare,[]);assert.equal(f.lastStatus,'');assert.equal(f.draws,1);
  assert.equal(f.selected.cls,'active');assert.equal(f.selected.attrs['aria-pressed'],'true');
  assert.equal(f.buttons.filter(b=>b.attrs['aria-pressed']==='true').length,1);
  assert.notEqual(f.selected,f.old);
  assert.equal(f.active,focused?f.selected:f.outside);assert.deepEqual(f.focusCalls,focused?[{preventScroll:true}]:[]);
 });
}
