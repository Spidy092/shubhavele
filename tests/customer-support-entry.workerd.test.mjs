import test from 'node:test';
import assert from 'node:assert/strict';
import {supportFixture} from './fixtures/customer-support-local.mjs';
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
 assert.deepEqual(await f.json(await f.call(url,{cookie:a.cookie}),200),{case:row});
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
