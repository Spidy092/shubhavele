import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvites} from './index.js';

// Actual ordinary mount, inert editor controls and measurement canvas only.
// No real storage, image decode/upload/export, network or customer records.
function fixture(initial={},write){
 const nodes=new Map(),listeners=new Map(),calls=[],storage=new Map(Object.entries(initial));let focused='';
 const node=(sel,textContent='')=>({innerHTML:'',textContent,value:'',disabled:false,classList:{remove(){}},focus(){focused=sel}});
 const root={set innerHTML(html){
   nodes.clear();
   for(const sel of ['.inv-art','.inv-extra','.inv-rows','.inv-count','[data-act=removePhoto]','[data-act=replay]','.inv-rows fieldset:last-child input','[data-act=addEvent]','[data-mode="invitation"]','[data-mode="date"]','[data-mode="card"]'])nodes.set(sel,node(sel));
   for(const cls of ['inv-savemark','inv-status','inv-readiness','inv-programme-status']){
    const match=html.match(new RegExp('<(?:p|span) class="'+cls+'" role="status">([^<]*)<\\/(?:p|span)>'));
    if(match)nodes.set('.'+cls,node('.'+cls,match[1]));
   }
   for(const act of ['undoEdit','redoEdit']){
    const match=html.match(new RegExp('<button type="button" data-act="'+act+'"([^>]*)>[^<]+<\\/button>'));
    if(match){const sel='[data-act='+act+']',button=node(sel);button.disabled=match[1].includes('disabled');nodes.set(sel,button)}
   }
   for(const match of html.matchAll(/<input data-field="([^"]+)"[^>]*\bvalue="([^"]*)"/g)){const sel='[data-field="'+match[1]+'"]',el=node(sel);el.value=match[2];nodes.set(sel,el)}
   const msg=html.match(/<textarea data-field="message"[^>]*>([^<]*)<\/textarea>/);
   if(msg){const sel='[data-field="message"]',el=node(sel);el.value=msg[1];nodes.set(sel,el)}
  },
  querySelector(sel){if(/^\.inv-rows \[data-event="\d+"\]$/.test(sel))return node(sel);return nodes.get(sel)??null},
  addEventListener(k,f){listeners.set(k,f)},removeEventListener(k){listeners.delete(k)},contains(){return true}
 };
 const ctx={project:{},load:(k,v)=>storage.get(k)??v,save:(k,v)=>{const copy=structuredClone(v);calls.push([k,copy]);if(k==='stationery-mode-v1'||!write){storage.set(k,copy);return}return write(k,copy)}};
 const field=(field,value)=>{const el=nodes.get('[data-field="'+field+'"]');if(el)el.value=value;listeners.get('input')({target:{dataset:{field},value,matches:s=>s==='[data-field]'}})};
 const event=(i,part,value)=>listeners.get('input')({target:{dataset:{event:String(i),part},value,matches:s=>s==='[data-event]'}});
 const act=async (act,i)=>{focused='[data-act='+act+']';await listeners.get('click')({target:{closest:()=>({dataset:{act,i:String(i)}})}})};
 const mode=async mode=>listeners.get('click')({target:{closest:()=>({dataset:{mode}})}});
 const motion=checked=>listeners.get('change')({target:{checked,matches:s=>s==='[data-motion]'}});
 return {root,ctx,field,event,act,mode,motion,documents:()=>calls.filter(([k])=>k.startsWith('stationery-document-v1:')),value:f=>nodes.get('[data-field="'+f+'"]')?.value,button:act=>nodes.get('[data-act='+act+']'),focused:()=>focused,last:()=>calls.filter(([k])=>k.startsWith('stationery-document-v1:')).at(-1)?.[1],status:cls=>nodes.get('.'+cls)?.textContent};
}
async function withFixture(run,initial={},write){
 const old=globalThis.document;
 globalThis.document={createElement(tag){assert.equal(tag,'canvas','Only preview measurement is permitted');return {getContext:()=>({measureText:s=>({width:String(s).length*9})})}}};
 const f=fixture(initial,write);let clean;
 try{clean=mountInvites(f.root,f.ctx);await run(f)}
 finally{clean?.();await Promise.resolve();if(old===undefined)delete globalThis.document;else globalThis.document=old}
}
const flush=async()=>{await Promise.resolve();await Promise.resolve()};
const undo='undoEdit',redo='redoEdit',key='stationery-document-v1:';
const state=f=>[f.button(undo)?.disabled,f.button(redo)?.disabled];

test('existing text undo and redo stay local, save once per effective action and reset redo only for genuine edits',async()=>{
 await withFixture(async f=>{
  assert.deepEqual(state(f),[true,true]);
  await f.act(undo);await f.act(redo);assert.equal(f.documents().length,0);
  f.field('one','Fictional Mira');f.field('date','2028-02-29');assert.deepEqual(state(f),[false,true]);
  await f.act(undo);assert.equal(f.value('date'),'');assert.equal(f.last().one,'Fictional Mira');assert.equal(f.last().date,'');assert.deepEqual(state(f),[false,false]);
  await f.act(undo);assert.equal(f.value('one'),'');assert.deepEqual(state(f),[true,false]);assert.equal(f.focused(),'[data-act=redoEdit]');assert.equal(f.documents().length,4);
  await f.act(redo);await f.act(redo);assert.equal(f.value('one'),'Fictional Mira');assert.equal(f.value('date'),'2028-02-29');assert.deepEqual(state(f),[false,true]);assert.equal(f.focused(),'[data-act=undoEdit]');assert.equal(f.documents().length,6);
  await f.act(undo);assert.equal(f.value('date'),'');assert.deepEqual(state(f),[false,false]);
  f.field('one','Fictional Mira');assert.deepEqual(state(f),[false,false],'Existing unchanged input save does not create history or clear redo');
  f.field('message','Fictional note');assert.deepEqual(state(f),[false,true]);
  const n=f.documents().length;await f.act(redo);assert.equal(f.documents().length,n);assert.equal(f.last().message,'Fictional note');
 });
});

test('programme add, edit, reorder and remove can be undone/redone with exact existing row values and omission guidance',async()=>{
 await withFixture(async f=>{
  await f.act('addEvent',0);f.event(0,'when','Fictional 9am');assert.match(f.status('inv-programme-status'),/1 unnamed ceremony/);
  f.event(0,'title','Fictional first');f.event(0,'where','Fictional garden');assert.equal(f.status('inv-programme-status'),'');
  await f.act('undoEdit');assert.equal(f.last().events[0].where,'');await f.act('undoEdit');assert.equal(f.last().events[0].title,'');assert.match(f.status('inv-programme-status'),/1 unnamed ceremony/);
  await f.act(redo);await f.act(redo);assert.deepEqual(f.last().events,[{title:'Fictional first',when:'Fictional 9am',where:'Fictional garden'}]);
  await f.act('addEvent',1);f.event(1,'title','Fictional second');f.event(1,'where','Fictional hall');
  await f.act('up',1);assert.deepEqual(f.last().events.map(e=>e.title),['Fictional second','Fictional first']);
  await f.act('removeEvent',0);assert.equal(f.last().events.length,1);
  await f.act(undo);assert.deepEqual(f.last().events.map(e=>e.title),['Fictional second','Fictional first']);assert.equal(f.last().events[0].where,'Fictional hall');
  await f.act(undo);assert.deepEqual(f.last().events.map(e=>e.title),['Fictional first','Fictional second']);assert.equal(f.last().events[0].when,'Fictional 9am');
  await f.act(redo);await f.act(redo);assert.deepEqual(f.last().events,[{title:'Fictional first',when:'Fictional 9am',where:'Fictional garden'}]);assert.equal(f.documents().length,17);
 });
});

test('history stays with each edition and excludes its existing portrait marker and motion value',async()=>{
 // An intentionally non-image fixture marker: no decode or photo operation.
 const photo='data:image/png;base64,AA==';
 await withFixture(async f=>{
  f.field('one','Fictional invitation');await f.motion(false);assert.equal(f.last().motion,false);
  await f.act(undo);assert.equal(f.last().one,'');assert.equal(f.last().photo,photo);assert.equal(f.last().motion,false);assert.deepEqual(state(f),[true,false]);
  await f.mode('date');assert.deepEqual(state(f),[true,true]);f.field('one','Fictional date');
  await f.mode('card');assert.deepEqual(state(f),[true,true]);await f.act(undo);assert.equal(f.documents().length,4);
  await f.mode('invitation');assert.deepEqual(state(f),[true,false]);await f.act(redo);assert.equal(f.last().one,'Fictional invitation');assert.equal(f.last().photo,photo);assert.equal(f.last().motion,false);
  await f.mode('date');assert.deepEqual(state(f),[false,true]);await f.act(undo);assert.equal(f.last().one,'');assert.equal(f.last().mode,'date');
  assert.deepEqual(f.documents().map(([k])=>k),[key+'invitation',key+'invitation',key+'invitation',key+'date',key+'invitation',key+'date']);
 },{[key+'invitation']:{photo}});
});

test('in-memory history keeps only the latest thirty text edits and disabled boundaries do not save',async()=>{
 await withFixture(async f=>{
  for(let i=1;i<=31;i++)f.field('one','Fictional '+i);
  for(let i=0;i<30;i++)await f.act(undo);
  assert.equal(f.last().one,'Fictional 1');assert.deepEqual(state(f),[true,false]);const n=f.documents().length;await f.act(undo);assert.equal(f.documents().length,n);
  for(let i=0;i<30;i++)await f.act(redo);
  assert.equal(f.last().one,'Fictional 31');assert.deepEqual(state(f),[false,true]);assert.equal(f.documents().length,91);await f.act(redo);assert.equal(f.documents().length,91);
 });
});

test('undo and redo use the existing current-edition save receipt without stale completion overriding a newer edit',async()=>{
 const pending=[];
 await withFixture(async f=>{
  f.field('one','Fictional A');await f.act(undo);assert.equal(f.status('inv-savemark'),'Saving draft…');assert.equal(f.last().one,'');
  pending[0].resolve();await flush();assert.equal(f.status('inv-savemark'),'Saving draft…');
  pending[1].reject(Error('fictional write failure'));await flush();assert.equal(f.status('inv-savemark'),'Not saved');
  await f.act(redo);assert.equal(f.last().one,'Fictional A');assert.equal(f.status('inv-savemark'),'Saving draft…');pending[2].resolve();await flush();assert.equal(f.status('inv-savemark'),'Draft saved');
  assert.equal(f.documents().length,3);
 },{},()=>new Promise((resolve,reject)=>pending.push({resolve,reject})));
});

test('reordering two identical programme rows keeps existing redo and adds no text history',async()=>{
 await withFixture(async f=>{
  await f.act('addEvent',0);await f.act('addEvent',1);
  f.field('one','Fictional name');await f.act(undo);assert.deepEqual(state(f),[false,false]);assert.equal(f.last().one,'');
  const before=f.documents().length;
  await f.act('down',0);assert.equal(f.documents().length,before+1,'Existing reorder still saves exactly once');
  assert.deepEqual(f.last().events,[{title:'',when:'',where:''},{title:'',when:'',where:''}]);
  assert.deepEqual(state(f),[false,false],'No tracked change leaves redo available');
  await f.act(redo);assert.equal(f.last().one,'Fictional name');
  await f.act(undo);assert.equal(f.last().one,'');
  await f.act(undo);assert.equal(f.last().events.length,1,'No duplicate history step was inserted by the identical reorder');
 });
});

test('normalized no-op history exhaustion restores focus without saving or focusing a disabled control',async()=>{
 await withFixture(async f=>{
  // Synthetic value to exercise existing edition re-entry normalization; not a native date widget claim.
  f.field('date','not-a-date');
  await f.mode('date');await f.mode('invitation');assert.equal(f.value('date'),'');assert.deepEqual(state(f),[false,true]);
  const before=f.documents().length;await f.act(undo);
  assert.equal(f.documents().length,before);assert.deepEqual(state(f),[true,true]);
  assert.equal(f.focused(),'[data-field="one"]');
 });
});
