import test from 'node:test';
import assert from 'node:assert/strict';
import {supportFixture} from './fixtures/customer-support-local.mjs';
import {projectCustomerSupportHistory} from '../workers/application/customer-support-entry.mjs';
const root='/api/support/requests';
const input={clientRequestId:'ordinary-support-retry',category:'platform_technical',subject:'Fictional invitation help',message:'A fictional continuity support question.'};

test('ordinary verified requester submits and checks one private receipt; exact retry and scope', {timeout:120000},async t=>{
 const f=await supportFixture(t),a=await f.account('support-a'),b=await f.account('support-b');
 const submit=(data,context=encodeURIComponent(a.id))=>f.call(root,{cookie:a.cookie,method:'POST',data,headers:{'x-invitation-context':context}});
 assert.equal((await f.call(root)).status,401);
 const metadata=await f.json(await f.call(root,{cookie:a.cookie}),200);
 assert.deepEqual(metadata.categories,[{category:'self_service_help',available:true},{category:'studio_assistance',available:false},{category:'platform_technical',available:true},{category:'custom_build_inquiry',available:true}]);
 // Ordinary stale form guard: same current verified account, stale/missing UI context.
 assert.deepEqual(await f.json(await submit(input,'fixture-stale-form'),409),{error:'support_account_changed'});
 assert.deepEqual(await f.json(await f.post(a.cookie,root,input),409),{error:'support_account_changed'});
 assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,0);
 for(const extra of [{relatedStudioId:'fixture-studio'},{relatedSiteId:'fixture-project'},{requesterId:b.id}]){
  assert.equal((await submit({...input,...extra})).status,400);
 }
 assert.equal((await submit({...input,category:'studio_assistance'})).status,409);
 assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,0);
 const first=await f.json(await submit(input),201),row=first.case;
 assert.equal(first.replayed,false);assert.match(row.acknowledgementCode,/^SV-SUP-[A-F0-9]{8}$/);
 assert.equal(row.state,'submitted');assert.equal(row.subject,input.subject);assert.equal(row.authorizesCharge,false);assert.equal(row.guaranteesDeadline,false);
 assert.equal('id' in row,false);assert.equal('routingQueue' in row,false);
 assert.deepEqual(await f.json(await submit(input),200),{case:row,replayed:true});
 assert.equal((await submit({...input,subject:'Different question'})).status,409);
 const url=root+'/'+row.acknowledgementCode;
 assert.deepEqual(await f.json(await f.call(url,{cookie:a.cookie}),200),{case:row,history:[{state:'submitted',recordedAt:row.createdAt}]});
 assert.equal((await f.call(url,{cookie:b.cookie})).status,404);
 assert.equal((await f.call(url)).status,401);
 assert.equal((await f.call(root+'?list=all',{cookie:a.cookie})).status,404);
 assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,1);
 assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM support_intake_events').first()).n,1);
});

test('local support gate defaults off without any case or event', {timeout:120000},async t=>{
 const f=await supportFixture(t,{enabled:false}),a=await f.account('support-off');
 assert.equal((await f.call(root,{cookie:a.cookie})).status,404);
 assert.equal((await f.call(root,{cookie:a.cookie,method:'POST',data:input,headers:{'x-invitation-context':encodeURIComponent(a.id)}})).status,404);
 assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM support_intake_requests').first()).n,0);
 assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM support_intake_events').first()).n,0);
});

const event=(previous_state,next_state,recorded_at,action=next_state)=>({previous_state,next_state,recorded_at,action});
test('private history projector preserves exact lifecycle order even at equal timestamps; only state/time',()=>{
 const submitted=event(null,'submitted',100),ack=event('submitted','acknowledged',100),
   routed=event('acknowledged','routed',200),closed=event('routed','closed',300);
 const rows=[closed,{...ack,actor_id:'fictional-internal',note:'fixture-internal-note'},submitted,routed];
 const receipt={state:'closed',createdAt:100,updatedAt:300};
 assert.deepEqual(projectCustomerSupportHistory(rows,receipt),[
  {state:'submitted',recordedAt:100},{state:'acknowledged',recordedAt:100},
  {state:'routed',recordedAt:200},{state:'closed',recordedAt:300}
 ]);
 assert.deepEqual(rows.map(row=>row.next_state),['closed','acknowledged','submitted','routed']);
 assert.deepEqual(projectCustomerSupportHistory([event('submitted','closed',100),submitted],
  {state:'closed',createdAt:100,updatedAt:100}),[{state:'submitted',recordedAt:100},{state:'closed',recordedAt:100}]);
});
test('private history projector refuses missing, malformed or mismatched recorded chain without inventing events',()=>{
 const submitted=event(null,'submitted',100),ack=event('submitted','acknowledged',200),receipt={state:'acknowledged',createdAt:100,updatedAt:200};
 for(const rows of [
  [],[ack],[submitted],[submitted,ack,ack],[submitted,event('routed','acknowledged',200)],
  [submitted,event('submitted','acknowledged',99)],[submitted,event('submitted','acknowledged',NaN)],
  [submitted,event('submitted','acknowledged',200,'routed')],[submitted,event('submitted','unrecognized',200)],
  [submitted,event('submitted','acknowledged',201)],[event(null,'submitted',99),ack],
 ]){
  assert.equal(projectCustomerSupportHistory(rows,receipt),null);
 }
 assert.equal(projectCustomerSupportHistory([submitted,ack],{...receipt,state:'routed'}),null);
 assert.equal(projectCustomerSupportHistory([submitted,ack],{...receipt,createdAt:101}),null);
});
