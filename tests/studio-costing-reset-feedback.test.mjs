import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const reset=source.match(/  function resetDraft\(\)\{[\s\S]*?\n  \}/)?.[0];
assert.ok(reset,'existing ordinary reset helper');
const message='Enter events and a currently valid rate sheet. The server calculates the total and peak gateway demand.';
function fixture(marked=[]){
 const calls=[],rateInputs=new Map(['fictional-a','fictional-b','fictional-c'].map(key=>{
  const attributes=new Map([['aria-describedby','help-'+key]]);
  if(marked.includes(key))attributes.set('aria-invalid','true');
  return [key,{value:'fictional',attributes,removeAttribute(name){attributes.delete(name)}}];
 }));
 // Native form.reset resets form values, not aria attributes on persistent controls.
 const form={reset(){calls.push('form.reset');for(const input of rateInputs.values())input.value=''}};
 const events={replaceChildren(){calls.push('events.replaceChildren')}};
 const applyMode=mode=>calls.push('mode:'+mode);
 const addEvent=()=>calls.push('addEvent');
 const invalidate=text=>calls.push('invalidate:'+text);
 const formDirty=Function('form','rateInputs','events','applyMode','addEvent','invalidate',
  'let formDirty=true;'+reset+'\nresetDraft();return formDirty;')(form,rateInputs,events,applyMode,addEvent,invalidate);
 return {calls,rateInputs,formDirty};
}
function ordinaryReset(f){
 assert.deepEqual(f.calls,['form.reset','events.replaceChildren','mode:micros','addEvent','invalidate:'+message]);
 assert.equal(f.formDirty,false);
 assert.deepEqual([...f.rateInputs.values()].map(input=>input.value),['','','']);
}
test('discarding a failed rate draft clears its stale invalid presentation',()=>{
 const f=fixture(['fictional-a']);
 ordinaryReset(f);
 assert.equal(f.rateInputs.get('fictional-a').attributes.has('aria-invalid'),false);
});
test('fresh ordinary reset keeps the same mode, event and invalidation behavior',()=>{
 const f=fixture();
 ordinaryReset(f);
 assert.ok([...f.rateInputs.values()].every(input=>!input.attributes.has('aria-invalid')));
});
test('all previously marked rate controls clear while their existing help remains',()=>{
 const f=fixture(['fictional-a','fictional-c']);
 ordinaryReset(f);
 for(const [key,input] of f.rateInputs){
  assert.deepEqual([...input.attributes],[['aria-describedby','help-'+key]]);
 }
});
