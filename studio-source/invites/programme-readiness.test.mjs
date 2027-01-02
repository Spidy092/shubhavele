import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvites} from './index.js';

// Inert actual stationery mount: only text-measurement canvas is stubbed.
// No real storage, portrait, file export, browser or customer records.
function fixture(){
 const nodes=new Map(),listeners=new Map(),calls=[],storage=new Map();
 const node=(initial='')=>{let text=initial;return {innerHTML:'',writes:0,classList:{remove(){}},focus(){},get textContent(){return text},set textContent(v){text=v;this.writes++}}};
 const root={set innerHTML(html){
   nodes.clear();
   for(const sel of ['.inv-art','.inv-extra','.inv-rows','.inv-count','[data-act=removePhoto]','[data-act=replay]','.inv-rows fieldset:last-child input','[data-act=addEvent]','[data-mode="invitation"]','[data-mode="date"]','[data-mode="card"]'])nodes.set(sel,node());
   for(const cls of ['inv-savemark','inv-status','inv-readiness','inv-programme-status']){
    const match=html.match(new RegExp('<(?:p|span) class="'+cls+'" role="status">([^<]*)<\\/(?:p|span)>'));
    if(match)nodes.set('.'+cls,node(match[1]));
   }
  },
  querySelector(sel){if(/^\.inv-rows \[data-event="\d+"\]$/.test(sel))return node();return nodes.get(sel)??null},
  addEventListener(k,f){listeners.set(k,f)},removeEventListener(k){listeners.delete(k)},contains(){return true}
 };
 const ctx={project:{},load:(k,v)=>storage.get(k)??v,save:(k,v)=>{const copy=structuredClone(v);calls.push([k,copy]);storage.set(k,copy)}};
 const edit=(i,part,value)=>listeners.get('input')({target:{dataset:{event:String(i),part},value,matches:s=>s==='[data-event]'}});
 const act=async (act,i)=>listeners.get('click')({target:{closest:()=>({dataset:{act,i:String(i)}})}});
 const mode=async mode=>listeners.get('click')({target:{closest:()=>({dataset:{mode}})}});
 return {root,ctx,calls,storage,edit,act,mode,status:()=>root.querySelector('.inv-programme-status'),preview:()=>root.querySelector('.inv-extra').innerHTML,count:()=>root.querySelector('.inv-count').textContent,documents:()=>calls.filter(([k])=>k.startsWith('stationery-document-v1:'))};
}
async function withFixture(run){
 const old=globalThis.document;
 globalThis.document={createElement(tag){assert.equal(tag,'canvas','Only preview measurement is permitted');return {getContext:()=>({measureText:s=>({width:String(s).length*9})})}}};
 const f=fixture();let cleanup;
 try{cleanup=mountInvites(f.root,f.ctx);await run(f)}
 finally{cleanup?.();await Promise.resolve();if(old===undefined)delete globalThis.document;else globalThis.document=old}
}
const one='1 unnamed ceremony contains details not shown in the preview. Add its name to include those details.';
const two='2 unnamed ceremonies contain details not shown in the preview. Add their names to include those details.';

test('programme warns when saved draft details are omitted by the existing unnamed ceremony preview rule',async()=>{
 await withFixture(async f=>{
  await f.act('addEvent',0);assert.equal(f.count(),'· 1');
  f.edit(0,'when','Fictional 9am');f.edit(0,'where','Fictional garden');
  assert.equal(f.preview().includes('Fictional 9am'),false);assert.equal(f.preview().includes('Fictional garden'),false);
  assert.deepEqual(f.documents().at(-1)[1].events,[{title:'',when:'Fictional 9am',where:'Fictional garden'}]);
  assert.equal(f.status()?.textContent,one);
  assert.equal(f.status().writes,1,'Same omission count is not repeatedly announced');
  f.edit(0,'title','   ');assert.equal(f.status().textContent,one);assert.equal(f.status().writes,1);
  f.edit(0,'title','Fictional ceremony');assert.equal(f.status().textContent,'');assert.equal(f.status().writes,2);
  assert.equal(f.preview().includes('Fictional 9am'),true);assert.equal(f.preview().includes('Fictional garden'),true);
  f.edit(0,'title','');assert.equal(f.status().textContent,one);assert.equal(f.status().writes,3);
  assert.equal(f.preview().includes('Fictional 9am'),false);assert.equal(f.preview().includes('Fictional garden'),false);
  assert.equal(f.documents().length,6,'Only existing add/edit operations save a draft');
 });
});

test('programme omission count ignores untouched and whitespace-only rows, survives sorting and clears on removal',async()=>{
 await withFixture(async f=>{
  assert.equal(f.status()?.textContent,'');assert.equal(f.status().writes,0);
  await f.act('addEvent',0);await f.act('addEvent',1);await f.act('addEvent',2);
  f.edit(0,'when','Fictional first time');f.edit(1,'where','Fictional second venue');f.edit(2,'where','   ');
  assert.equal(f.status().textContent,two);assert.equal(f.status().writes,2);
  await f.act('down',0);assert.equal(f.status().textContent,two);assert.equal(f.status().writes,2);
  assert.deepEqual(f.documents().at(-1)[1].events,[{title:'',when:'',where:'Fictional second venue'},{title:'',when:'Fictional first time',where:''},{title:'',when:'',where:'   '}]);
  await f.act('removeEvent',0);assert.equal(f.status().textContent,one);assert.equal(f.count(),'· 2');
  await f.act('removeEvent',0);assert.equal(f.status().textContent,'');assert.equal(f.count(),'· 1');
  assert.equal(f.documents().length,9);
 });
});

test('programme status initializes from the same edition draft and never carries into another edition',async()=>{
 await withFixture(async f=>{
  await f.act('addEvent',0);f.edit(0,'where','Fictional retained place');assert.equal(f.status()?.textContent,one);
  await f.mode('date');assert.equal(f.status().textContent,'');assert.equal(f.status().writes,0);
  await f.mode('card');assert.equal(f.status().textContent,'');assert.equal(f.status().writes,0);
  await f.mode('invitation');assert.equal(f.status().textContent,one);assert.equal(f.status().writes,0,'Existing omission is visible in the remounted markup');
  assert.equal(f.documents().length,2);assert.equal(f.preview().includes('Fictional retained place'),false);
  f.edit(0,'title','Fictional ceremony name');assert.equal(f.status().textContent,'');assert.equal(f.preview().includes('Fictional retained place'),true);
  assert.equal(f.documents().length,3);
 });
});
