import test from 'node:test';
import assert from 'node:assert/strict';
import {createSettingsPublisher} from '../workers/operator-access/settings/customer-publication.mjs';
import {createCustomerPolicyReaders} from '../workers/application/customer-policy-readers.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS as keys} from '../workers/application/customer-planning.mjs';

test('fictional authorized settings list to publisher to Customer adapter',async()=>{
  const settings=keys.map(key=>({key,revision:1,recordedAt:1,actorSubject:'private',
    reason:'private',value:key.endsWith('_enabled')?false:key.endsWith('_currency')?'INR':2}));
  settings.push({key:'private.other',value:'private'});
  let allowed=true;
  const publisher=createSettingsPublisher(async ({group})=>{
    if(!allowed) throw Error('private');
    return {group,observedAt:Date.now(),settings};
  });
  const read=createCustomerPolicyReaders(publisher).customerPlanningReadPolicy;
  const request=()=>({requestReceivedAt:Date.now()});
  const before=await read(request());
  assert.equal(before.rows.length,15);
  assert.equal(before.rows[0].value,false);
  assert.doesNotMatch(JSON.stringify(before),/private|reason|actorSubject/);
  settings[0].value=true;
  settings[0].revision++;
  assert.equal((await read(request())).rows[0].value,true);
  assert.equal(before.rows[0].value,false);
  allowed=false;
  assert.equal(await read(request()),null);
});
test('unknown groups never call the source, mixed or stale data never publish',async()=>{
  let calls=0;
  const publisher=createSettingsPublisher(async()=>{calls++;return {group:'planning',settings:[],observedAt:1};});
  const read=group=>publisher.readPublished({group,requestReceivedAt:Date.now()});
  assert.equal(await read('billing'),null);
  assert.equal(calls,0);
  assert.equal(await read('suggestions'),null);
  assert.equal(await read('planning'),null);
  assert.equal(await read('registrationDraft'),null);
});
