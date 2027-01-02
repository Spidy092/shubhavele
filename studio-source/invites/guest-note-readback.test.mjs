import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvites} from './index.js';

// Actual local mount; simulate only the HTML textarea parser's leading LF rule.
// No browser, real storage, image, export or network.
function fixture(initial){
 const nodes=new Map(),listeners=new Map(),calls=[];let markup='';
 const el=()=>({innerHTML:'',textContent:'',value:'',disabled:false,classList:{remove(){}},focus(){}});
 const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"})[k]);
 const root={set innerHTML(html){
   markup=html;nodes.clear();
   for(const key of ['.inv-art','.inv-extra','.inv-readiness','.inv-programme-status','.inv-rows','.inv-count','.inv-savemark','.inv-status','[data-act=removePhoto]','[data-act=replay]','[data-act=undoEdit]','[data-act=redoEdit]','[data-mode="invitation"]','[data-mode="date"]','[data-mode="card"]'])nodes.set(key,el());
   const raw=html.match(/<textarea data-field="message"[^>]*>([^]*?)<\/textarea>/)?.[1];
   assert.notEqual(raw,undefined);
   // Native HTML parser ignores one leading LF after a textarea start tag.
   nodes.set('[data-field="message"]',{...el(),value:decode(raw.replace(/^\n/,''))});
  },
  querySelector:s=>nodes.get(s)??null,contains(){return true},addEventListener(k,f){listeners.set(k,f)},removeEventListener(k){listeners.delete(k)}};
 const ctx={project:{},load:(k,v)=>initial[k]??v,save:(k,v)=>{calls.push([k,structuredClone(v)])}};
 const field=()=>nodes.get('[data-field="message"]');
 const edit=value=>{field().value=value;listeners.get('input')({target:{dataset:{field:'message'},value,matches:s=>s==='[data-field]'}})};
 const mode=async mode=>listeners.get('click')({target:{closest:()=>({dataset:{mode}})}});
 return {root,ctx,calls,field,edit,mode,markup:()=>markup};
}
async function run(initial,fn){
 const old=globalThis.document;
 globalThis.document={createElement(tag){assert.equal(tag,'canvas');return {getContext:()=>({measureText:s=>({width:String(s).length*9})})}}};
 const f=fixture(initial);let dispose;
 try{dispose=mountInvites(f.root,f.ctx);await fn(f)}finally{dispose?.();await Promise.resolve();if(old===undefined)delete globalThis.document;else globalThis.document=old}
}
const key='stationery-document-v1:';
test('initial guest note preserves one leading LF and escaped literal text without saving',async()=>{
 const message='\nFictional welcome <tag> & "quote"';
 await run({[key+'invitation']:{message}},f=>{
  assert.equal(f.field().value,message);assert.match(f.markup(),/&lt;tag&gt; &amp; &quot;quote&quot;/);assert.deepEqual(f.calls,[]);
 });
});
test('edition return preserves two leading LFs and subsequent text editing still saves exactly once',async()=>{
 const message='\n\nFictional welcome\nSecond line',other='Fictional date note';
 await run({[key+'invitation']:{message},[key+'date']:{message:other}},async f=>{
  assert.equal(f.field().value,message);
  await f.mode('date');assert.equal(f.field().value,other);
  await f.mode('invitation');assert.equal(f.field().value,message);
  assert.deepEqual(f.calls,[['stationery-mode-v1','date'],['stationery-mode-v1','invitation']]);
  f.edit(f.field().value+'\nThird line');
  assert.equal(f.calls.length,3);assert.equal(f.calls[2][0],key+'invitation');assert.equal(f.calls[2][1].message,message+'\nThird line');
  await f.mode('date');await f.mode('invitation');assert.equal(f.field().value,message+'\nThird line');
  assert.equal(f.calls.filter(([k])=>k.startsWith(key)).length,1);
 });
});
test('normal and blank notes remain unchanged on layout with no document saves',async()=>{
 await run({[key+'invitation']:{message:'Fictional line\nAnother'}},async f=>{
  assert.equal(f.field().value,'Fictional line\nAnother');assert.deepEqual(f.calls,[]);
  await f.mode('card');assert.equal(f.field().value,'');
  assert.deepEqual(f.calls,[['stationery-mode-v1','card']]);
 });
});
