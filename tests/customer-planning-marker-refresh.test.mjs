import test from 'node:test';
import assert from 'node:assert/strict';
import * as planning from '../public/app/customer-planning.js';
const {createCustomerPlanningController}=planning;

// Inert DOM doubles only for the existing controller's ordinary event handlers.
// No service, browser, network, account, settings authority or real planning data.
class Element {
 constructor(tag='div',text=''){this.tagName=tag;this.textContent=text;this.children=[];this.listeners={};this.dataset={};this.attributes={};this.hidden=false;this.disabled=false;}
 append(...nodes){this.children.push(...nodes);}
 prepend(...nodes){this.children.unshift(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attributes[k]=String(v);}
 addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}
 fire(k){for(const fn of this.listeners[k]??[])fn();}
 focus(){}
}
const names=['panel','modules','detail','tool-heading','status','limits','items','total','select','add','save','check','discard'];
const owner='fictional-owner',invitationId='00000000-0000-4000-8000-000000000001',rowId='00000000-0000-4000-8000-000000000002';
const a='a'.repeat(64),b='b'.repeat(64);
const limits={entryLimit:2,labelLimit:30},changedLimits={entryLimit:1,labelLimit:30};
const configured=(configRef=a,l=limits)=>({available:true,state:'configured',configRef,limits:l});
const off=state=>({available:false,state});
const marker=(tasks=configured(),seating=off('disabled'),accommodation=off('incomplete'),budgets=off('unavailable'))=>({modules:{tasks,seating,accommodation,budgets}});
const items=[{id:rowId,label:'Fictional saved entry',done:false}];
const record=(configRef=a,l=limits,version=1,rows=items)=>({available:true,state:'configured',module:'tasks',configRef,limits:l,version,selected:true,hasSavedItems:rows.length>0,withinCurrentLimits:true,items:structuredClone(rows)});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function fixture(t){
 const nodes=Object.fromEntries(names.map(name=>['customer-planning-'+name,new Element()]));
 const old=globalThis.document;
 globalThis.document={getElementById:id=>nodes[id],createElement:tag=>new Element(tag)};
 t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old;});
 const inv={},calls=[];let current={inv,ownerId:owner,invitationId,selection:1,epoch:1,ready:true,marker:marker()},response=record(),pending=null,nextMarker=marker(configured(b,changedLimits)),refreshError=null,refreshPending=null;
 const refreshes=[];
 const ui=createCustomerPlanningController({readContext:()=>current,confirmLeave:()=>true,
  refreshMarker:async(c,stillCurrent)=>{
   assert.ok(stillCurrent());refreshes.push({c,stillCurrent});
   if(refreshPending)await refreshPending.promise;
   if(!stillCurrent())return false;
   if(refreshError)throw refreshError;
   current={...current,marker:planning.normalizeCustomerPlanningMarker(nextMarker)};return true;
  },api:async(path,options)=>{
  calls.push({path,method:options?.method??'GET',body:options?.json});
  if(options?.method==='POST'&&pending)return pending.promise;
  if(response instanceof Error)throw response;
  return structuredClone(response);
 }});
 const el=name=>nodes['customer-planning-'+name];
 const choose=async()=>{el('modules').children.find(x=>x.dataset.planningModule==='tasks').fire('click');await flush();};
 const edit=text=>{const input=el('items').children[0].children[0].children[0];input.value=text;input.fire('input');};
 const update=(next)=>{current={...current,...next};ui.render();};
 return {ui,el,calls,choose,edit,update,refreshes,marker:v=>{nextMarker=v;},refreshError:v=>{refreshError=v;},holdRefresh:()=>refreshPending=deferred(),reply:v=>{response=v;},hold:()=>pending=deferred(),posts:()=>calls.filter(x=>x.method==='POST')};
}


async function mismatch(t){
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional staged entry');
 f.reply(record(b,changedLimits));f.el('check').fire('click');await flush();
 assert.match(f.el('status').textContent,/configuration differs/i);
 assert.equal(f.el('save').disabled,true);assert.equal(f.el('items').children.length,0);
 assert.equal(f.refreshes.length,0);assert.equal(f.posts().length,0);
 return f;
}

test('explicit mismatch refresh reads current matching marker and preserves staged review without a write',async t=>{
 const f=await mismatch(t);
 f.el('check').fire('click');await flush();
 assert.equal(f.refreshes.length,1);assert.equal(f.calls.length,3);
 assert.equal(f.el('check').textContent,'Check saved planning');
 assert.equal(f.el('discard').hidden,false);
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');
 assert.equal(f.posts().length,0);assert.equal(f.el('save').disabled,true);
 f.el('discard').fire('click');assert.equal(f.el('items').children[0].children[0].children[0].value,items[0].label);
});

test('transient owned-detail read failure preserves stage, no planning read or write until explicit retry',async t=>{
 const f=await mismatch(t);f.refreshError(Error('fictional transient'));
 f.el('check').fire('click');await flush();
 assert.match(f.el('status').textContent,/could not refresh.*staged/i);
 assert.equal(f.el('check').textContent,'Refresh planning availability');assert.equal(f.calls.length,2);
 assert.equal(f.el('save').disabled,true);assert.equal(f.posts().length,0);
 f.refreshError(null);f.el('check').fire('click');await flush();
 assert.equal(f.refreshes.length,2);assert.equal(f.calls.length,3);
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');
 assert.equal(f.posts().length,0);
});

test('late refresh cannot apply after same tab selection or verified owner changed',async t=>{
 for(const changed of [{inv:{},selection:2,invitationId:'00000000-0000-4000-8000-000000000009'},{ownerId:'another-fictional-owner',epoch:2}]){
  const f=await mismatch(t),pending=f.holdRefresh();f.el('check').fire('click');await flush();
  assert.equal(f.refreshes.length,1);assert.equal(f.refreshes[0].stillCurrent(),true);
  f.update({...changed,marker:null});assert.equal(f.refreshes[0].stillCurrent(),false);
  pending.resolve();await flush();
  assert.equal(f.el('panel').hidden,true);assert.equal(f.el('items').children.length,0);
  assert.equal(f.calls.length,2);assert.equal(f.posts().length,0);
 }
});

test('disabled, absent, malformed or denied refreshed marker cannot expose values or write',async t=>{
 for(const value of [marker(off('disabled'),configured()),null,{modules:{tasks:configured()}},'denied']){
  const f=await mismatch(t);
  if(value==='denied')f.refreshError(Object.assign(Error('denied'),{status:403}));else f.marker(value);
  f.el('check').fire('click');await flush();
  assert.equal(f.refreshes.length,1);assert.equal(f.el('detail').hidden,true);
  assert.equal(f.el('items').children.length,0);assert.equal(f.calls.length,2);assert.equal(f.posts().length,0);
  if(value===null||value?.modules&&!value.modules.seating)assert.equal(f.el('panel').hidden,true);
  if(value==='denied')assert.match(f.el('status').textContent,/unavailable for this account/i);
 }
});

test('matching-version ACK with changed limits requires explicit owned-detail refresh before reconciliation',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional staged entry');
 f.reply(record(a,changedLimits,2,[{...items[0],label:'Fictional staged entry'}]));
 f.el('save').fire('click');await flush();
 assert.match(f.el('status').textContent,/could not confirm.*configuration differs/i);
 assert.equal(f.posts().length,1);assert.equal(f.refreshes.length,0);
 f.reply(record(b,changedLimits));f.el('check').fire('click');await flush();
 assert.equal(f.refreshes.length,1);assert.equal(f.el('discard').hidden,false);
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');
 assert.equal(f.posts().length,1);
});

test('timed-out detail refresh cannot apply a late marker; explicit retry can reconcile',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=await mismatch(t),pending=f.holdRefresh();f.el('check').fire('click');await flush();
 assert.equal(f.refreshes.length,1);assert.equal(f.refreshes[0].stillCurrent(),true);
 t.mock.timers.tick(10000);await flush();
 assert.equal(f.refreshes[0].stillCurrent(),false);assert.match(f.el('status').textContent,/could not refresh.*staged/i);
 assert.equal(f.el('check').disabled,false);assert.equal(f.calls.length,2);assert.equal(f.posts().length,0);
 pending.resolve();await flush();assert.equal(f.calls.length,2);assert.equal(f.el('items').children.length,0);
 f.el('check').fire('click');await flush();assert.equal(f.refreshes.length,2);assert.equal(f.calls.length,3);
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');assert.equal(f.posts().length,0);
});
