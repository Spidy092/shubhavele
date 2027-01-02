import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvites} from './index.js';

// Inert ordinary editor fixture: no browser, upload, export, or real records.
// Exercise the actual mount and its input/mode listeners. Only preview text
// measurement uses a stub canvas; any other document element is an error.
function fixture(){
 const storage=new Map(),listeners=new Map(),nodes=new Map();
 const node=(initial='')=>{let text=initial;return {innerHTML:'',writes:0,classList:{remove(){}},focus(){},get textContent(){return text},set textContent(v){text=v;this.writes++}}};
 const root={markup:'',set innerHTML(html){
   this.markup=html;nodes.clear();
   for(const sel of ['.inv-savemark','.inv-status','.inv-art','.inv-extra','.inv-rows','.inv-count','[data-act=removePhoto]','[data-act=replay]','[data-mode="invitation"]','[data-mode="date"]','[data-mode="card"]'])nodes.set(sel,node());
   const match=html.match(/<p class="inv-readiness" role="status">([^<]*)<\/p>/);
   if(match)nodes.set('.inv-readiness',node(match[1]));
  },
  querySelector(sel){return nodes.get(sel)??null},
  addEventListener(k,fn){listeners.set(k,fn)},removeEventListener(k){listeners.delete(k)},contains(){return true}
 };
 const ctx={project:{},load:(k,fallback)=>storage.get(k)??fallback,save:(k,v)=>storage.set(k,structuredClone(v))};
 const field=(name,value)=>listeners.get('input')({target:{value,dataset:{field:name},matches:sel=>sel==='[data-field]'}});
 const mode=async name=>listeners.get('click')({target:{closest:()=>({dataset:{mode:name}})}});
 return {root,ctx,storage,field,mode,status:()=>root.querySelector('.inv-readiness')};
}
test('local stationery draft correction appears before any export and updates only when needed',async()=>{
 const oldDocument=globalThis.document;
 globalThis.document={createElement(tag){assert.equal(tag,'canvas','Only preview measurement is permitted');return {getContext:()=>({measureText:text=>({width:String(text).length*9})})}}};
 let cleanup;
 try{
  const f=fixture();cleanup=mountInvites(f.root,f.ctx);
  const first='Enter a first name before exporting.',date='Choose a valid date before exporting.',ready='Name and date supplied for this draft. Rights, print approval and publication are not verified.';
  assert.equal(f.status()?.textContent,first);
  assert.equal(f.status().writes,0,'Initial status text is in the mounted markup');
  f.field('venue','Fictional garden');
  assert.equal(f.status().textContent,first);assert.equal(f.status().writes,0);
  f.field('one','Fictional Mira');assert.equal(f.status().textContent,date);assert.equal(f.status().writes,1);
  f.field('date','2028-02-30');assert.equal(f.status().textContent,date);assert.equal(f.status().writes,1);
  f.field('date','2028-02-29');assert.equal(f.status().textContent,ready);assert.equal(f.status().writes,2);
  f.field('time','09:00');assert.equal(f.status().textContent,ready);assert.equal(f.status().writes,2);
  f.field('one','   ');assert.equal(f.status().textContent,first);assert.equal(f.status().writes,3);
  f.field('one','Fictional Mira');assert.equal(f.status().textContent,ready);
  await f.mode('date');assert.equal(f.status().textContent,first);assert.equal(f.status().writes,0);
  await f.mode('card');assert.equal(f.status().textContent,first);assert.equal(f.status().writes,0);
  await f.mode('invitation');assert.equal(f.status().textContent,ready);assert.equal(f.status().writes,0);
  assert.equal(f.storage.get('stationery-document-v1:invitation').date,'2028-02-29');
  assert.equal(f.storage.get('stationery-document-v1:invitation').one,'Fictional Mira');
  assert.match(f.root.markup,/Print approval and rights are not verified in Studio\./);
 }finally{
  cleanup?.();await Promise.resolve();
  if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
 }
});
