import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {supportFixture} from './fixtures/customer-support-local.mjs';
import {recordCustomBuildCaseIdentity} from '../workers/application/custom-build-handoff.mjs';
import {recordInitialCustomBuildAssignment} from '../workers/application/custom-build-assignment.mjs';

// Existing ordinary verified customer intake/receipt and #239/#257 isolated
// historical metadata only. No operator assignment, designer access, approval,
// quote, payment, notification, grant, production schema or route is created.
const root='/api/support/requests';
async function applyOptional(db,path){
 const sql=await readFile(new URL('../'+path,import.meta.url),'utf8');
 let statement='',trigger=false;
 for(const line of sql.split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;
  statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){
   await db.prepare(statement).run();statement='';trigger=false;
  }
 }
 assert.equal(statement,'');
}

test('actual local custom design inquiry receipt survives retry and private history without inferring customer or designer access from historical metadata',{timeout:120000},async t=>{
 const f=await supportFixture(t),a=await f.account('custom-inquiry-owner'),b=await f.account('custom-inquiry-other');
 assert.notEqual(a.id,b.id);
 for(const actor of [a,b]){
  const session=await f.json(await f.call('/api/auth/get-session',{cookie:actor.cookie}),200);
  assert.equal(session.user.id,actor.id);assert.equal(session.user.emailVerified,true);
 }
 const names=async()=> (await f.db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()).results.map(x=>x.name);
 const priorTables=await names();
 // Only the existing ordinary auth/support and two historical metadata
 // schemas are present. There is no order, capture, entitlement, publication
 // or grant store to operate, no pricing or operator capability.
 await applyOptional(f.db,'workers/application/optional-migrations/custom-build-handoff/0001.sql');
 await applyOptional(f.db,'workers/application/optional-migrations/custom-build-handoff/0002_initial_assignment.sql');
 const expectedTables=[...priorTables,'custom_build_cases','custom_build_case_initial_assignments'].sort();
 assert.deepEqual(await names(),expectedTables);
 const all=async table=>(await f.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results;
 const intake=async()=>Promise.all(['support_intake_requests','support_intake_events'].map(all));
 const mapping=async()=>Promise.all(['custom_build_cases','custom_build_case_initial_assignments'].map(all));
 assert.deepEqual(await intake(),[[],[]]);assert.deepEqual(await mapping(),[[],[]]);
 const submit=(actor,data,context=encodeURIComponent(actor.id))=>f.call(root,{
  method:'POST',cookie:actor.cookie,headers:{'x-invitation-context':context},data
 });
 const input={clientRequestId:'fictional-custom-inquiry-intent',category:'custom_build_inquiry',
  subject:'Fictional invitation design inquiry',message:'Fictional private brief for a custom invitation.'};
 const read=(actor,code)=>f.call(root+'/'+code,{cookie:actor?.cookie});
 const cap=await f.json(await f.call(root,{cookie:a.cookie}),200);
 assert.deepEqual(cap.categories.find(x=>x.category==='custom_build_inquiry'),{category:'custom_build_inquiry',available:true});
 for(const [extra,status] of [[{ownerId:b.id},400],[{caseId:'fictional-case-pregrant'},400],
   [{assignedSubject:'fictional-designer'},400],[{approval:true},400],[{amountPaisa:100},400],
   [{relatedSiteId:'fictional-unverified-site'},400]]){
  assert.equal((await submit(a,{...input,...extra})).status,status);
 }
 assert.deepEqual(await f.json(await submit(a,input,encodeURIComponent(b.id)),409),{error:'support_account_changed'});
 assert.equal((await f.call(root,{method:'POST',data:input,headers:{'x-invitation-context':encodeURIComponent(a.id)}})).status,401);
 assert.deepEqual(await intake(),[[],[]]);assert.deepEqual(await mapping(),[[],[]]);
 // Existing real customer route commits its acknowledgement; discard the
 // response body to exercise exact retry after a missing acknowledged result.
 const lost=await submit(a,input);assert.equal(lost.status,201);await lost.body?.cancel();
 const committed=await intake();assert.equal(committed[0].length,1);assert.equal(committed[1].length,1);
 const request=committed[0][0],event=committed[1][0];
 assert.equal(request.requester_id,a.id);assert.equal(request.client_request_id,input.clientRequestId);
 assert.equal(request.category,'custom_build_inquiry');assert.equal(request.routing_queue,'custom_builds');
 assert.equal(request.subject,input.subject);assert.equal(request.message,input.message);
 assert.equal(request.state,'submitted');assert.equal(request.related_site_id,null);assert.equal(request.related_studio_id,null);
 assert.equal(request.authorizes_charge,0);assert.equal(request.guarantees_deadline,0);
 assert.equal(event.request_id,request.id);assert.equal(event.actor_id,a.id);assert.equal(event.action,'submitted');
 assert.equal(event.previous_state,null);assert.equal(event.next_state,'submitted');assert.equal(event.recorded_at,request.created_at);
 const retry=await f.json(await submit(a,input),200);
 const receipt={acknowledgementCode:request.acknowledgement_code,category:'custom_build_inquiry',subject:input.subject,
   state:'submitted',createdAt:request.created_at,updatedAt:request.updated_at,closedAt:null,resolutionNote:null,
   authorizesCharge:false,guaranteesDeadline:false,
   notice:'Submitting a support or custom build request does not authorize charges or guarantee a deadline.'};
 const expected={case:receipt,history:[{state:'submitted',recordedAt:request.created_at}]};
 assert.match(receipt.acknowledgementCode,/^SV-SUP-[A-F0-9]{8}$/);
 assert.deepEqual(retry,{case:receipt,replayed:true});
 assert.deepEqual(await intake(),committed);assert.deepEqual(await mapping(),[[],[]]);
 const assertOwn=async()=>assert.deepEqual(await f.json(await read(a,receipt.acknowledgementCode),200),expected);
 const assertPrivate=async()=>{
  assert.equal((await read(b,receipt.acknowledgementCode)).status,404);
  assert.equal((await read(null,receipt.acknowledgementCode)).status,401);
  assert.equal((await f.call(root+'?list=all',{cookie:a.cookie})).status,404);
 };
 await assertOwn();await assertPrivate();
 assert.equal((await submit(a,{...input,subject:'Changed fictional brief'})).status,409);
 assert.deepEqual(await intake(),committed);
 // Identical client request key in another authenticated account is not the
 // original owner's record or permission. Its private receipt is separate.
 const other=await f.json(await submit(b,input),201);
 assert.equal(other.replayed,false);assert.notEqual(other.case.acknowledgementCode,receipt.acknowledgementCode);
 assert.equal((await read(a,other.case.acknowledgementCode)).status,404);
 assert.deepEqual(await f.json(await read(b,other.case.acknowledgementCode),200),
  {case:other.case,history:[{state:'submitted',recordedAt:other.case.createdAt}]});
 const actualIntakes=await intake();assert.deepEqual(actualIntakes.map(x=>x.length),[2,2]);
 assert.deepEqual(await mapping(),[[],[]]);
 // Exact #239/#257 data-only helper calls are fixed synthetic historical
 // records. These attribution strings are not existing user/account IDs,
 // actual actors, assigned designers, or authority-bearing credentials.
 const handoff={caseId:'fictional-derived-case',intakeRequestId:request.id,handoffId:'fictional-historical-handoff',
   recordedBy:'fictional-recorded-attribution',authorityRef:'fictional-historical-reference',recordedAt:request.updated_at};
 const handoffReceipt={caseId:handoff.caseId,intakeRequestId:request.id,handoffId:handoff.handoffId,recordedAt:handoff.recordedAt};
 assert.deepEqual(await recordCustomBuildCaseIdentity(f.db,handoff),{ok:true,status:201,replayed:false,receipt:handoffReceipt});
 assert.deepEqual(await recordCustomBuildCaseIdentity(f.db,handoff),{ok:true,status:200,replayed:true,receipt:handoffReceipt});
 assert.equal((await recordCustomBuildCaseIdentity(f.db,{...handoff,handoffId:'fictional-conflicting-handoff'})).status,409);
 assert.deepEqual(await intake(),actualIntakes);
 await assertOwn();await assertPrivate();
 const assignment={caseId:handoff.caseId,caseHandoffId:handoff.handoffId,assignmentId:'fictional-historical-attribution',
   assignedSubject:'fictional-subject-metadata',recordedBy:'fictional-recorder-metadata',
   authorityRef:'fictional-assignment-reference',recordedAt:handoff.recordedAt};
 const assignmentReceipt={caseId:assignment.caseId,caseHandoffId:assignment.caseHandoffId,assignmentId:assignment.assignmentId,recordedAt:assignment.recordedAt};
 assert.equal((await recordInitialCustomBuildAssignment(f.db,{...assignment,caseHandoffId:'fictional-wrong-handoff'})).status,409);
 assert.deepEqual(await recordInitialCustomBuildAssignment(f.db,assignment),{ok:true,status:201,replayed:false,receipt:assignmentReceipt});
 assert.deepEqual(await recordInitialCustomBuildAssignment(f.db,assignment),{ok:true,status:200,replayed:true,receipt:assignmentReceipt});
 assert.equal((await recordInitialCustomBuildAssignment(f.db,{...assignment,assignedSubject:'fictional-conflicting-subject'})).status,409);
 const linked=await mapping();assert.deepEqual(linked.map(x=>x.length),[1,1]);
 assert.equal(linked[0][0].intake_request_id,request.id);assert.equal(linked[1][0].case_id,handoff.caseId);
 assert.equal(linked[1][0].case_handoff_id,handoff.handoffId);
 // Neither internal historical record changes actual customer-visible state
 // or exposes private metadata. Account separation and old retry remain exact.
 await assertOwn();await assertPrivate();
 assert.deepEqual(await f.json(await submit(a,input),200),{case:receipt,replayed:true});
 assert.deepEqual(await f.json(await read(b,other.case.acknowledgementCode),200),
  {case:other.case,history:[{state:'submitted',recordedAt:other.case.createdAt}]});
 assert.deepEqual(await intake(),actualIntakes);assert.deepEqual(await mapping(),linked);
 assert.deepEqual(await names(),expectedTables);
 assert.deepEqual((await f.db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 t.diagnostic('Actual local custom inquiry, deliberately discarded initial acknowledgement and stable retry, same verified owner private receipt/history, separate same-key account, exact historical identity and assignment metadata unchanged; no actual designer assignment/authority, design approval, quotation, payment, publication or deployment.');
});
