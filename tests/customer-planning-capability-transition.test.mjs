import test from 'node:test';
import assert from 'node:assert/strict';
import {createCustomerPlanningController} from '../public/app/customer-planning.js';

// Inert DOM doubles only for the existing controller's ordinary event handlers.
// No service, browser, network, account, settings authority or real planning data.
class Element {
 constructor(tag='div',text=''){this.tagName=tag;this.textContent=text;this.children=[];this.listeners={};this.dataset={};this.attributes={};this.hidden=false;this.disabled=false;}
 append(...nodes){this.children.push(...nodes);}
 prepend(...nodes){this.children.unshift(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attributes[k]=String(v);}
 getAttribute(k){return this.attributes[k]??null;}
 removeAttribute(k){delete this.attributes[k];}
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
 const inv={},calls=[];let current={inv,ownerId:owner,invitationId,selection:1,epoch:1,ready:true,marker:marker()},response=record(),pending=null;
 const ui=createCustomerPlanningController({readContext:()=>current,confirmLeave:()=>true,api:async(path,options)=>{
  calls.push({path,method:options?.method??'GET',body:options?.json});
  if(options?.method==='POST'&&pending)return pending.promise;
  if(response instanceof Error)throw response;
  return structuredClone(response);
 }});
 const el=name=>nodes['customer-planning-'+name];
 const choose=async()=>{el('modules').children.find(x=>x.dataset.planningModule==='tasks').fire('click');await flush();};
 const edit=text=>{const input=el('items').children[0].children[0].children[0];input.value=text;input.fire('input');};
 const update=(next)=>{current={...current,...next};ui.render();};
 return {ui,el,calls,choose,edit,update,reply:v=>{response=v;},hold:()=>pending=deferred(),posts:()=>calls.filter(x=>x.method==='POST')};
}

test('only explicit unavailable marker states are visible as non-actionable text; omitted marker hides the panel',async t=>{
 const f=fixture(t);f.ui.render();
 const children=f.el('modules').children;
 assert.deepEqual(children.filter(x=>x.tagName==='button').map(x=>x.dataset.planningModule),['tasks']);
 const notices=children.filter(x=>x.tagName!=='button').map(x=>x.textContent);
 assert.deepEqual(notices,['Seating — Disabled','Accommodation — Configuration incomplete','Budget — Unavailable']);
 assert.equal(f.calls.length,0);
 f.update({marker:null});assert.equal(f.el('panel').hidden,true);
 assert.equal(f.el('modules').children.length,0);assert.equal(f.calls.length,0);
});

test('same owner and selection changed configuration requires an explicit read and retains staged text for review',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional staged entry');
 assert.equal(f.el('save').disabled,false);
 f.update({marker:marker(configured(b,changedLimits))});
 assert.equal(f.el('save').hidden,true);assert.equal(f.el('save').disabled,true);
 assert.match(f.el('status').textContent,/configuration changed/i);
 f.el('save').fire('click');await flush();assert.equal(f.posts().length,0);assert.equal(f.calls.length,1);
 f.reply(record(b,changedLimits));f.el('check').fire('click');await flush();
 assert.equal(f.el('discard').hidden,false);
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');
 assert.equal(f.el('save').disabled,true);
 f.el('discard').fire('click');assert.equal(f.el('items').children[0].children[0].children[0].value,items[0].label);
 f.edit('Fictional accepted entry');f.reply(record(b,changedLimits,2,[{...items[0],label:'Fictional accepted entry'}]));
 f.el('save').fire('click');await flush();
 assert.equal(f.posts().length,1);assert.equal(f.posts()[0].body.configRef,b);assert.equal(f.posts()[0].body.version,1);
 assert.equal(f.el('status').textContent,'Planning saved.');
});

test('in-flight old result cannot confirm a changed active capability; no second write before explicit reconciliation',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional old staged entry');
 const pending=f.hold();f.el('save').fire('click');await flush();
 assert.equal(f.posts().length,1);
 f.update({marker:marker(configured(b,changedLimits))});
 assert.equal(f.el('save').disabled,true);
 f.el('save').fire('click');await flush();assert.equal(f.posts().length,1);
 pending.resolve(record(a,limits,2,[{...items[0],label:'Fictional old staged entry'}]));await flush();
 assert.match(f.el('status').textContent,/earlier planning request has settled.*check saved planning/i);
 assert.equal(f.el('save').disabled,true);assert.equal(f.posts().length,1);
});

test('disabled active module clears displayed entries without a write; explicit fresh marker allows a deliberate re-open',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional staged entry');
 f.update({marker:marker(off('disabled'),configured())});
 assert.equal(f.el('detail').hidden,true);assert.equal(f.el('items').children.length,0);
 assert.match(f.el('status').textContent,/disabled/i);assert.equal(f.posts().length,0);
 f.update({marker:marker(configured(b,changedLimits))});
 f.reply(record(b,changedLimits));await f.choose();
 assert.equal(f.el('items').children[0].children[0].children[0].value,items[0].label);
 assert.equal(f.posts().length,0);
 f.update({ownerId:'another-fictional-owner',invitationId:'00000000-0000-4000-8000-000000000003'});
 assert.equal(f.el('detail').hidden,true);assert.equal(f.el('items').children.length,0);
});

test('actual denial keeps prior marker choices hidden and cannot be undone by a same-scope marker refresh',async t=>{
 const f=fixture(t);f.ui.render();
 f.reply(Object.assign(Error('denied'),{status:403}));await f.choose();
 assert.match(f.el('status').textContent,/unavailable for this account/i);
 assert.equal(f.el('modules').children.length,0);
 f.update({marker:marker(configured(b,changedLimits))});
 assert.equal(f.el('modules').children.length,0);assert.equal(f.posts().length,0);
});

test('disabling with an unresolved earlier write makes no false no-write claim',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional old staged entry');
 const pending=f.hold();f.el('save').fire('click');await flush();
 f.update({marker:marker(off('disabled'),configured())});
 assert.match(f.el('status').textContent,/earlier request may have been saved/i);
 assert.equal(f.el('items').children.length,0);assert.equal(f.posts().length,1);
 pending.resolve(record(a,limits,2,[{...items[0],label:'Fictional old staged entry'}]));await flush();
 assert.equal(f.el('detail').hidden,true);assert.equal(f.posts().length,1);
});

test('well-shaped mismatched GET cannot replace the current module marker or unlock stale writes',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional staged entry');
 f.update({marker:marker(configured(b,changedLimits))});
 for(const wrong of [record(a,limits),record('c'.repeat(64),changedLimits),record(b,limits)]){
  f.reply(wrong);f.el('check').fire('click');await flush();
  assert.equal(f.el('save').disabled,true);
  assert.match(f.el('status').textContent,/configuration.*reopen/i);
  f.el('save').fire('click');await flush();assert.equal(f.posts().length,0);
 }
 f.reply(record(b,changedLimits));f.el('check').fire('click');await flush();
 assert.equal(f.el('discard').hidden,false);
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');
 assert.equal(f.posts().length,0);
});

test('ACK with matching version/ref/values but different current limits is unconfirmed',async t=>{
 const f=fixture(t);f.ui.render();await f.choose();f.edit('Fictional staged entry');
 f.reply(record(a,changedLimits,2,[{...items[0],label:'Fictional staged entry'}]));
 f.el('save').fire('click');await flush();
 assert.equal(f.posts().length,1);
 assert.notEqual(f.el('status').textContent,'Planning saved.');
 assert.match(f.el('status').textContent,/configuration.*reopen/i);
 assert.equal(f.el('save').disabled,true);
 f.el('save').fire('click');await flush();assert.equal(f.posts().length,1);
 f.reply(record(a,limits,1,items));f.el('check').fire('click');await flush();
 assert.equal(f.el('items').children[0].children[0].children[0].value,'Fictional staged entry');
 assert.equal(f.posts().length,1);
});
