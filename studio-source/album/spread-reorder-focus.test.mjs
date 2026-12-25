import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {move} from './model.mjs';
// Execute the real existing reorder branch and browse function with a fictional
// working-copy fixture. draw() replaces controls; browser geometry is not measured.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const extract=(start,end)=>{
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'existing album UI anchors');
 return source.slice(a,b);
};
const reorder=extract("else if(act==='up'||act==='down')"," else if(act==='delete'");
const browse=extract('function browse(i)',' function changed()');
function fixture({cur,act,focused=true}){
 const state={spreads:[{id:'a'},{id:'b'},{id:'c'},{id:'d'}],proofs:[{id:'frozen'}]};
 const document={activeElement:null},outside={id:'outside'};
 let controls={},saved=[],announced=[],draws=0;
 const make=id=>({id,focus(){document.activeElement=this;}});
 const update=i=>{
   if(Object.values(controls).includes(document.activeElement))document.activeElement=null;
   controls={up:i>0?make('up'):null,down:i<state.spreads.length-1?make('down'):null};
 };
 update(cur);
 const el=controls[act]||make(act);
 document.activeElement=focused?el:outside;
 const host={querySelector(selector){
   const key=selector.match(/data-act="([^"]+)"/)?.[1];
   return controls[key]||null;
 }};
 const run=new Function('state','cur','act','document','el','host','move','persist','note','update','drawCount',`
   let side,which;
   const activePages=()=>['left'];
   const draw=()=>{drawCount();update(cur)};
   ${browse}
   if(false){} ${reorder}
   return cur;
 `);
 const position=run(state,cur,act,document,el,host,move,()=>saved.push(state.spreads.map(s=>s.id)),v=>announced.push(v),update,()=>draws++)??cur;
 return {position,sequence:state.spreads.map(s=>s.id),proofs:state.proofs,focus:document.activeElement?.id,draws,saved,announced};
}
for(const {cur,act,expected,focus,sequence} of [
 {cur:2,act:'up',expected:1,focus:'up',sequence:['a','c','b','d']},
 {cur:1,act:'down',expected:2,focus:'down',sequence:['a','c','b','d']},
 {cur:1,act:'up',expected:0,focus:'down',sequence:['b','a','c','d']},
 {cur:2,act:'down',expected:3,focus:'up',sequence:['a','b','d','c']}
])test('reorder '+act+' at '+cur+' retains usability and announces position',()=>{
 const f=fixture({cur,act});
 assert.equal(f.position,expected);
 assert.deepEqual(f.sequence,sequence);
 assert.deepEqual(f.saved,[sequence]);
 assert.equal(f.draws,1);
 assert.deepEqual(f.proofs,[{id:'frozen'}]);
 assert.equal(f.focus,focus);
 assert.deepEqual(f.announced,['Spread moved to position '+(expected+1)+' of 4 in the working copy.']);
});
test('pointer reorder does not steal unrelated focus',()=>{
 const f=fixture({cur:1,act:'down',focused:false});
 assert.equal(f.focus,'outside');assert.equal(f.position,2);
});
test('invalid boundary action changes nothing',()=>{
 const f=fixture({cur:0,act:'up'});
 assert.deepEqual(f.sequence,['a','b','c','d']);assert.equal(f.position,0);
 assert.equal(f.draws,0);assert.deepEqual(f.saved,[]);assert.deepEqual(f.announced,[]);
});
