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
 const field=(field,value)=>{const el=nodes.get('[data-field="'+field+'"]');assert.ok(el);el.value=value;el.dataset={field};el.matches=s=>s==='[data-field]';listeners.get('input')({target:el})};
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

const unsupported='Choose a date with a four-digit year. Your draft date has not changed.';
test('unsupported native-shaped extended year preserves an existing date without document save or history',async()=>{
 await withFixture(async f=>{
  assert.equal(f.value('date'),'2028-02-29');
  f.field('date','10000-01-01');
  assert.equal(f.value('date'),'2028-02-29');assert.equal(f.status('inv-status'),unsupported);
  assert.equal(f.documents().length,0);assert.deepEqual(state(f),[true,true]);
  await f.mode('card');await f.mode('invitation');
  assert.equal(f.value('date'),'2028-02-29');assert.equal(f.documents().length,0);
 },{[key+'invitation']:{one:'Fictional',date:'2028-02-29'}});
});
test('empty date stays empty on rejected extended year; later valid and clear actions save once and clear only validation notice',async()=>{
 await withFixture(async f=>{
  f.field('date','12345-12-01');assert.equal(f.value('date'),'');assert.equal(f.status('inv-status'),unsupported);
  assert.equal(f.documents().length,0);assert.deepEqual(state(f),[true,true]);
  f.field('date','2028-02-29');assert.equal(f.value('date'),'2028-02-29');assert.equal(f.status('inv-status'),'');assert.equal(f.last().date,'2028-02-29');
  assert.equal(f.documents().length,1);assert.deepEqual(state(f),[false,true]);
  f.field('date','100000-01-01');assert.equal(f.value('date'),'2028-02-29');assert.equal(f.status('inv-status'),unsupported);
  assert.equal(f.documents().length,1);assert.deepEqual(state(f),[false,true]);
  f.field('date','');assert.equal(f.status('inv-status'),'');assert.equal(f.last().date,'');assert.equal(f.documents().length,2);
  await f.mode('card');await f.mode('invitation');assert.equal(f.value('date'),'');
  await f.act(undo);assert.equal(f.value('date'),'2028-02-29');assert.equal(f.documents().length,3);
  await f.act(undo);assert.equal(f.value('date'),'');assert.equal(f.documents().length,4);assert.deepEqual(state(f),[true,false]);
 });
});
test('existing ordinary valid leap date and deliberate clear retain normal save and reentry',async()=>{
 await withFixture(async f=>{
  f.field('date','2028-02-29');assert.equal(f.last().date,'2028-02-29');assert.equal(f.documents().length,1);
  await f.mode('card');await f.mode('invitation');assert.equal(f.value('date'),'2028-02-29');
  f.field('date','');assert.equal(f.last().date,'');assert.equal(f.documents().length,2);
  await f.mode('card');await f.mode('invitation');assert.equal(f.value('date'),'');
 });
});
