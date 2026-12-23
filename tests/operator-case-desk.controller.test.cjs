const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const mount = vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, 'fixtures/operator-case-desk/case-desk.js'), 'utf8') +
    '\nmountOperatorCaseDesk', {AbortController});
const refA = 'CASE-A72QL5', refB = 'CASE-B82TY1';
function summary(reference) {
  return {reference, category:'publishing', status:'open', updatedAt:'2026-12-22T08:16:00Z'};
}
class Control extends EventTarget {
  constructor() { super(); this.attributes = new Map(); this.cells = new Map(); this.value = ''; }
  setAttribute(k, v) { this.attributes.set(k, v); }
  removeAttribute(k) { this.attributes.delete(k); }
  querySelector(key) { if (!this.cells.has(key)) this.cells.set(key, {}); return this.cells.get(key); }
}
function fixture() {
  const elements = new Map(['case-lookup','case-ref','case-submit','case-result','status'].map(k=>[k,new Control()]));
  const doc = {getElementById:key=>elements.get(key)};
  const calls = [];
  function reader(reference,{signal}) { return new Promise((resolve,reject)=>calls.push({reference,signal,resolve,reject})); }
  const desk = mount(doc, reader);
  const form = elements.get('case-lookup'), field=elements.get('case-ref'), status=elements.get('status');
  const edit = ref=>{ field.value=ref;field.dispatchEvent(new Event('input')); };
  const submit = ()=>form.dispatchEvent(new Event('submit',{cancelable:true}));
  return {desk,reader,calls,form,field,status,edit,submit};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('repeat lookup while pending keeps one read, then failure permits explicit retry', async()=>{
  const {calls,form,field,status,edit,submit}=fixture();edit(refA);submit();
  // Native Enter or button activation can repeat the submit without an input change.
  submit();field.value=refA.toLowerCase();submit();
  assert.equal(calls.length,1);assert.equal(calls[0].signal.aborted,false);
  assert.equal(form.attributes.get('aria-busy'),'true');
  calls[0].reject(Error('fictional failure'));await tick();
  assert.equal(form.attributes.has('aria-busy'),false);assert.match(status.textContent,/Case unavailable/);
  submit();assert.equal(calls.length,2);calls[1].resolve(summary(refA));await tick();
  assert.equal(status.textContent,'Case summary shown.');
});
test('editing and switching source each release the pending lookup without stale rendering', async()=>{
  const {desk,reader,calls,field,status,edit,submit}=fixture();edit(refA);submit();
  edit(refB);assert.equal(calls[0].signal.aborted,true);submit();
  desk.replaceSource(reader);assert.equal(field.value,'');assert.equal(calls[1].signal.aborted,true);
  edit(refB);submit();assert.equal(calls.length,3);
  calls[2].reject(Error('synthetic'));await tick();const denied=status.textContent;
  calls[0].resolve(summary(refA));calls[1].resolve(summary(refB));await tick();
  assert.match(denied,/Case unavailable/);assert.equal(status.textContent,denied);
});
