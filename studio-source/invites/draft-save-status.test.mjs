import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvites} from './index.js';

// Inert actual editor mount. Stub text-measurement canvas only; no real
// persistence, portrait, export, browser, network or customer records.
function fixture(saveDocument){
 const storage=new Map(),listeners=new Map(),nodes=new Map(),calls=[],announcements=[];
 const node=(textContent='')=>({innerHTML:'',textContent,classList:{remove(){}},focus(){}});
 const root={set innerHTML(html){
   nodes.clear();
   for(const sel of ['.inv-art','.inv-extra','.inv-rows','.inv-count','[data-act=removePhoto]','[data-act=replay]','[data-mode="invitation"]','[data-mode="date"]','[data-mode="card"]'])nodes.set(sel,node());
   for(const cls of ['inv-savemark','inv-status','inv-readiness']){
    const match=html.match(new RegExp('<(?:p|span) class="'+cls+'" role="status">([^<]*)<\\/(?:p|span)>'));
    if(match)nodes.set('.'+cls,node(match[1]));
   }
  },
  querySelector(sel){return nodes.get(sel)??null},
  addEventListener(k,f){listeners.set(k,f)},removeEventListener(k){listeners.delete(k)},contains(){return true}
 };
 const ctx={project:{},load:(k,f)=>storage.get(k)??f,save:(k,v)=>{
   const snapshot=structuredClone(v);calls.push([k,snapshot]);
   if(k==='stationery-mode-v1'){storage.set(k,snapshot);return}
   return saveDocument(k,snapshot);
 },announce:m=>announcements.push(m)};
 const field=(name,value)=>listeners.get('input')({target:{value,dataset:{field:name},matches:s=>s==='[data-field]'}});
 const mode=async name=>listeners.get('click')({target:{closest:()=>({dataset:{mode:name}})}});
 return {root,ctx,field,mode,calls,announcements,status:()=>root.querySelector('.inv-savemark')?.textContent,notice:()=>root.querySelector('.inv-status')?.textContent,readiness:()=>root.querySelector('.inv-readiness')?.textContent,documentCalls:()=>calls.filter(([k])=>k!=='stationery-mode-v1')};
}
async function withFixture(saveDocument,run){
 const old=globalThis.document;
 globalThis.document={createElement(tag){assert.equal(tag,'canvas','Only preview measurement is permitted');return {getContext:()=>({measureText:s=>({width:String(s).length*9})})}}};
 const f=fixture(saveDocument);let cleanup;
 try{cleanup=mountInvites(f.root,f.ctx);await run(f,cleanup)}
 finally{cleanup?.();await Promise.resolve();if(old===undefined)delete globalThis.document;else globalThis.document=old}
}
const flush=async()=>{await Promise.resolve();await Promise.resolve()};
const key='stationery-document-v1:';
const failNotice='Draft not saved. Keep this tab open and download a copy.';
const rejectNotice='Could not save this draft. Keep the tab open and download a copy.';

test('failed local stationery save remains visible on returning to the same unsaved edition',async()=>{
 let fail=true;
 await withFixture(()=>{if(fail)throw Error('fictional local write failure')},async f=>{
  assert.equal(f.status(),'Project draft');assert.equal(f.notice(),'');
  f.field('one','Fictional Mira');
  assert.equal(f.status(),'Not saved');assert.equal(f.notice(),failNotice);
  await f.mode('date');assert.equal(f.status(),'Project draft');assert.equal(f.notice(),'');
  await f.mode('invitation');assert.equal(f.status(),'Not saved');assert.equal(f.notice(),failNotice);
  assert.equal(f.readiness(),'Choose a valid date before exporting.');
  assert.equal(f.documentCalls().length,1,'Mode changes do not retry an unsaved write');
  assert.equal(f.documentCalls()[0][0],key+'invitation');assert.equal(f.documentCalls()[0][1].one,'Fictional Mira');
  assert.deepEqual(f.announcements,[failNotice],'Returning does not replay a failure announcement');
  fail=false;f.field('date','2028-02-29');assert.equal(f.status(),'Saving draft…');assert.equal(f.notice(),'');
  await flush();assert.equal(f.status(),'Draft saved');assert.equal(f.notice(),'');
  assert.deepEqual(f.documentCalls().map(([k,v])=>[k,v.one,v.date]),[[key+'invitation','Fictional Mira',''],[key+'invitation','Fictional Mira','2028-02-29']]);
 });
});

test('delayed receipts update only their own stationery edition and retain the last result',async()=>{
 const pending=[];
 await withFixture((k,v)=>new Promise((resolve,reject)=>pending.push({k,v,resolve,reject})),async f=>{
  f.field('one','Fictional Mira');
  await f.mode('date');assert.equal(f.status(),'Project draft');
  pending[0].resolve();await flush();assert.equal(f.status(),'Project draft');assert.equal(f.notice(),'');
  await f.mode('invitation');assert.equal(f.status(),'Draft saved');
  f.field('date','2028-02-29');assert.equal(f.status(),'Saving draft…');
  await f.mode('date');f.field('one','Fictional Date');assert.equal(f.status(),'Saving draft…');
  pending[1].reject(Error('fictional delayed failure'));await flush();assert.equal(f.status(),'Saving draft…');assert.equal(f.notice(),'');assert.deepEqual(f.announcements,[]);
  pending[2].resolve();await flush();assert.equal(f.status(),'Draft saved');
  await f.mode('invitation');assert.equal(f.status(),'Not saved');assert.equal(f.notice(),rejectNotice);
  assert.equal(f.documentCalls().length,3);assert.deepEqual(pending.map(p=>[p.k,p.v.one,p.v.date]),[[key+'invitation','Fictional Mira',''],[key+'invitation','Fictional Mira','2028-02-29'],[key+'date','Fictional Date','']]);
  assert.deepEqual(f.announcements,[],'Inactive edition rejection does not announce over the current edition');
 });
});

test('older same-edition completion and completion after unmount cannot alter the current status',async()=>{
 const pending=[];
 await withFixture(()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),async (f,cleanup)=>{
  f.field('one','Fictional A');f.field('one','Fictional B');
  pending[1].resolve();await flush();assert.equal(f.status(),'Draft saved');
  pending[0].reject(Error('fictional old failure'));await flush();assert.equal(f.status(),'Draft saved');assert.equal(f.notice(),'');
  f.field('date','2028-02-29');f.field('venue','Fictional garden');
  pending[2].resolve();await flush();assert.equal(f.status(),'Saving draft…');
  pending[3].reject(Error('fictional current failure'));await flush();assert.equal(f.status(),'Not saved');assert.equal(f.notice(),rejectNotice);
  f.field('one','Fictional C');assert.equal(f.status(),'Saving draft…');assert.equal(f.notice(),'');
  cleanup();pending[4].reject(Error('fictional disposed failure'));await flush();assert.equal(f.status(),'Saving draft…');assert.equal(f.notice(),'');
  assert.deepEqual(f.announcements,[rejectNotice]);assert.equal(f.documentCalls().length,5);
 });
});
