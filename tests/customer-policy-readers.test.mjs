import test from 'node:test';
import assert from 'node:assert/strict';
import {createCustomerPolicyReaders} from '../workers/application/customer-policy-readers.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS as keys, normalizeCustomerPlanningPolicy} from '../workers/application/customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS as ai} from '../src/studio/assisted-suggestion-review.mjs';

const request = () => ({requestReceivedAt:Date.now()});
const snapshot = list => ({observedAt:Date.now(),actor:'fictional',rows:list.map((key,i)=>({
  key, revision:i+1, recordedAt:1, reason:'private',
  value:key.endsWith('_enabled') ? !key.includes('seating') : key.endsWith('_currency') ? 'INR' : 2
}))});
test('current independent module values reach the existing consumer without private fields',async()=>{
  const source = {readPublished({group}){return group==='planning'?snapshot(keys):null;}};
  const read=createCustomerPolicyReaders(source).customerPlanningReadPolicy;
  const req=request(), result=await read(req);
  assert.doesNotMatch(JSON.stringify(result),/actor|reason/);
  const {modules}=await normalizeCustomerPlanningPolicy(result,{...req,now:Date.now()});
  assert.equal(modules.tasks.state,'configured');
  assert.equal(modules.seating.state,'disabled');
  assert.equal(modules.budgets.limits.entryLimit,2);
  source.readPublished=()=>{throw Error('private')};
  assert.equal(await read(request()),null);
});
test('missing, duplicate, malformed, stale and future values are unavailable',async()=>{
  for(const change of [s=>s.rows.pop(),s=>s.rows[1]=s.rows[0],s=>s.rows[0].value='true',
    s=>s.observedAt=1,s=>s.observedAt=Number.MAX_SAFE_INTEGER]){
    const r=createCustomerPolicyReaders({readPublished(){const s=snapshot(keys);change(s);return s;}});
    assert.equal(await r.customerPlanningReadPolicy(request()),null);
  }
  for(const read of Object.values(createCustomerPolicyReaders())) assert.equal(await read(request()),null);
});
test('suggestion switches stay separate without processing or mutating input',async()=>{
  const req=request(), source=snapshot(ai);
  source.rows[1].value=false;
  const original=structuredClone(source);
  const r=createCustomerPolicyReaders({readPublished:()=>source});
  const result=await r.assistedSuggestionReadPolicy(req);
  assert.deepEqual(result.rows.map(x=>x.value),[true,false,true]);
  assert.deepEqual(source,original);
  assert.equal(await r.customerPlanningReadPolicy(req),null);
});
test('organizer limits are projected only for complete draft policy',async()=>{
  const raw={enabled:true,revision:1,recordedAt:1,currency:'INR',precision:2,
    minTicketMinor:1,maxTicketMinor:20,maxCapacity:10,quantityLimit:2,feeMinor:0,
    feePayer:'organizer',feeBasis:'per_ticket',reservationTtlMs:1000,maxDeadlineHorizonMs:1000,
    nameLimit:30,maxEvents:2,allowDuplicateNames:false,actor:'fictional'};
  const read=createCustomerPolicyReaders({readPublished:()=>({...raw,observedAt:Date.now()})}).eventRegistrationDraftReadPolicy;
  assert.equal((await read(request())).maxCapacity,10);
  assert.equal('actor' in await read(request()),false);
  raw.quantityLimit=11;
  assert.equal(await read(request()),null);
  raw.quantityLimit=2;raw.enabled=false;
  assert.equal(await read(request()),null);
});
