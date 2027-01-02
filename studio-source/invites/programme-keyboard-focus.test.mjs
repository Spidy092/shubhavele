import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvites} from './index.js';

// Existing local editor, fictional text rows and inert save receipts only.
function fixture(count){
 const nodes=new Map(),listeners=new Map(),writes=[];let focused='';
 const el=(sel,textContent='')=>({innerHTML:'',textContent,value:'',disabled:false,classList:{remove(){}},focus(){assert.equal(this.disabled,false);focused=sel}});
 const rowsEl=el('.inv-rows');
 Object.defineProperty(rowsEl,'innerHTML',{set(html){
  for(const key of nodes.keys())if(key.startsWith('row:'))nodes.delete(key);
  for(const match of html.matchAll(/<input data-event="(\d+)" data-part="title"[^>]*>/g)){
   const sel='.inv-rows [data-event="'+match[1]+'"]';nodes.set('row:'+sel,el(sel));
  }
  for(const match of html.matchAll(/<button data-act="(up|down|removeEvent)" data-i="(\d+)"([^>]*)>/g)){
   const sel='[data-act="'+match[1]+'"][data-i="'+match[2]+'"]',button=el(sel);button.disabled=match[3].includes('disabled');nodes.set('row:'+sel,button);
  }
 }});
 const root={set innerHTML(html){
  nodes.clear();nodes.set('.inv-rows',rowsEl);
  for(const sel of ['.inv-art','.inv-extra','.inv-count','[data-act=removePhoto]','[data-act=replay]','[data-act=addEvent]','.inv-rows fieldset:last-child input'])nodes.set(sel,el(sel));
  for(const cls of ['inv-savemark','inv-status','inv-readiness','inv-programme-status'])nodes.set('.'+cls,el('.'+cls));
  for(const act of ['undoEdit','redoEdit'])nodes.set('[data-act='+act+']',el('[data-act='+act+']'));
 },
 querySelector(sel){return nodes.get(sel)??nodes.get('row:'+sel)??null},contains(){return true},addEventListener(k,f){listeners.set(k,f)},removeEventListener(k){listeners.delete(k)}};
 const data=Array.from({length:count},(_,i)=>({title:'Fictional '+i,when:'Time '+i,where:'Place '+i}));
 const ctx={project:{},load:(k,v)=>k==='stationery-document-v1:invitation'?{events:data}:v,save:(k,v)=>writes.push([k,structuredClone(v)])};
 const click=async(act,i)=>{const sel='[data-act="'+act+'"][data-i="'+i+'"]',button=root.querySelector(sel);assert.ok(button&&!button.disabled);button.focus();await listeners.get('click')({target:{closest:()=>({dataset:{act,i:String(i)}})}})};
 return {root,ctx,click,focus:()=>focused,writes,latest:()=>writes.at(-1)?.[1]};
}
async function run(count,fn){
 const old=globalThis.document;
 globalThis.document={createElement(tag){assert.equal(tag,'canvas');return {getContext:()=>({measureText:s=>({width:String(s).length*9})})}}};
 const f=fixture(count);let clean;
 try{clean=mountInvites(f.root,f.ctx);await fn(f)}finally{clean?.();await Promise.resolve();if(old===undefined)delete globalThis.document;else globalThis.document=old;}
}
const titles=f=>f.latest().events.map(e=>e.title);
test('move retains the same usable arrow for repeated keyboard editing and an enabled opposite arrow at the edge',async()=>{
 await run(4,async f=>{
  await f.click('down',0);assert.equal(f.focus(),'[data-act="down"][data-i="1"]');assert.deepEqual(titles(f),['Fictional 1','Fictional 0','Fictional 2','Fictional 3']);
  await f.click('down',1);assert.equal(f.focus(),'[data-act="down"][data-i="2"]');
  await f.click('down',2);assert.equal(f.focus(),'[data-act="up"][data-i="3"]');
  await f.click('up',3);assert.equal(f.focus(),'[data-act="up"][data-i="2"]');
  await f.click('up',2);await f.click('up',1);assert.equal(f.focus(),'[data-act="down"][data-i="0"]');
  assert.deepEqual(titles(f),['Fictional 0','Fictional 1','Fictional 2','Fictional 3']);
  assert.equal(f.writes.length,6);
 });
});
test('removal stays near the old position in a full programme and preserves remaining row values',async()=>{
 await run(60,async f=>{
  await f.click('removeEvent',0);assert.equal(f.focus(),'.inv-rows [data-event="0"]');assert.equal(f.latest().events.length,59);assert.deepEqual(f.latest().events[0],{title:'Fictional 1',when:'Time 1',where:'Place 1'});
  await f.click('removeEvent',19);assert.equal(f.focus(),'.inv-rows [data-event="19"]');assert.equal(f.latest().events[19].title,'Fictional 21');
  await f.click('removeEvent',57);assert.equal(f.focus(),'.inv-rows [data-event="56"]');assert.equal(f.latest().events[56].title,'Fictional 58');assert.equal(f.writes.length,3);
 });
});
test('removing the only remaining ceremony focuses Add and saves once',async()=>{
 await run(1,async f=>{await f.click('removeEvent',0);assert.equal(f.focus(),'[data-act=addEvent]');assert.deepEqual(f.latest().events,[]);assert.equal(f.writes.length,1)});
});
