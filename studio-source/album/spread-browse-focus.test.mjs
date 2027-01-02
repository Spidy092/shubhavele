import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activePages} from './model.mjs';
// Existing working-copy navigation only, inert DOM replacement fixture.
// No gallery, storage service, proof action, export or real records.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
function extract(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'existing album UI anchors');return source.slice(a,b);
}
const branch=extract("else if(act==='prev'||act==='next')","\n else if(act==='frame')");
const browse=extract('function browse(i)',' function changed()');
function fixture({cur,act,i=null,focused=true,count=3}){
 const state={spreads:Array.from({length:count},(_,n)=>({id:'spread-'+n,mode:n===2?'panorama':'pages'})),proofs:[{id:'frozen',snapshot:{id:'unchanged'}}]};
 const before=JSON.stringify(state),document={activeElement:null},outside={id:'outside'};
 let controls={},draws=[],calls=[];
 const make=(id,disabled=false,index=null)=>({id,disabled,dataset:{act:id,i:index===null?undefined:String(index)},focus(options){assert.equal(disabled,false,'never focus an unavailable control');document.activeElement=this;calls.push({id,index,options});}});
 const update=position=>{
  if(Object.values(controls).includes(document.activeElement))document.activeElement=null;
  controls={prev:make('prev',position===0),next:make('next',position===count-1)};
  for(let n=0;n<count;n++)controls['go-'+n]=make('go',false,n);
 };
 update(cur);
 const el=act==='go'?controls['go-'+i]:controls[act];
 assert.ok(el&&!el.disabled,'fixture activates an existing enabled control');
 document.activeElement=focused?el:outside;
 const host={querySelector(selector){
  assert.ok(selector.endsWith(':not(:disabled)'));
  const action=selector.match(/data-act="([^"]+)"/)?.[1],n=selector.match(/data-i="([^"]+)"/)?.[1];
  const node=controls[action==='go'?'go-'+n:action];return node&&!node.disabled?node:null;
 }};
 const run=new Function('state','cur','act','el','document','host','activePages','update','draws','persist',`
  let side='right',which=2;const draw=()=>{draws.push({cur,side,which});update(cur);};
  ${browse}if(false){} ${branch} return {cur,side,which};
 `);
 const selection=run(state,cur,act,el,document,host,activePages,update,draws,()=>assert.fail('navigation must not persist'));
 return {...selection,focus:document.activeElement?.id??null,focusIndex:document.activeElement?.dataset?.i??null,calls,draws,unchanged:JSON.stringify(state)===before,disabled:{prev:controls.prev.disabled,next:controls.next.disabled}};
}
const cases=[
 {cur:0,act:'next',target:1,focus:'next'},
 {cur:1,act:'next',target:2,focus:'prev'},
 {cur:2,act:'prev',target:1,focus:'prev'},
 {cur:1,act:'prev',target:0,focus:'next'},
 {cur:0,act:'go',i:2,target:2,focus:'go',focusIndex:'2'},
 {cur:1,act:'go',i:1,target:1,focus:'go',focusIndex:'1'},
 {cur:0,act:'go',i:0,count:1,target:0,focus:'go',focusIndex:'0'},
 {cur:0,act:'next',focused:false,target:1,focus:'outside'},
 {cur:2,act:'prev',focused:false,target:1,focus:'outside'},
 {cur:0,act:'go',i:2,focused:false,target:2,focus:'outside'}
];
for(const c of cases)test('working spread '+c.act+' from '+c.cur+(c.i===undefined?'':' to '+c.i)+(c.count===1?' single':'')+(c.focused===false?' unrelated focus':''),()=>{
 const f=fixture(c),{target,focus,focusIndex=null,focused=true}=c;
 const side=target===2?'panorama':'left';
 assert.equal(f.cur,target);assert.equal(f.side,side);assert.equal(f.which,0);
 assert.deepEqual(f.draws,[{cur:target,side,which:0}]);assert.ok(f.unchanged);
 assert.equal(f.focus,focus);assert.equal(f.focusIndex,focusIndex);
 assert.deepEqual(f.calls,focused?[{id:focus,index:focusIndex===null?null:Number(focusIndex),options:{preventScroll:true}}]:[]);
 if(c.count===1)assert.deepEqual(f.disabled,{prev:true,next:true});
});
