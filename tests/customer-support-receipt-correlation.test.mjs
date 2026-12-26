import test from 'node:test';
import assert from 'node:assert/strict';
import {handleCustomerSupport} from '../workers/application/customer-support-entry.mjs';

// Ordinary GET adapter with an inert, fictional stored-read sequence. The
// already-resolved caller input is not a session verification/authority test.
// No real D1, record mutation, current account, role or staff operation.
const origin='https://127.0.0.1:8788';
const id='fictional-intake-one',code='SV-SUP-00000001',requester='fictional-requester';
const query=[
 'SELECT id FROM support_intake_requests WHERE requester_id=? AND acknowledgement_code=?',
 'SELECT * FROM support_intake_requests WHERE id = ? AND requester_id = ?',
 'SELECT e.action,e.previous_state,e.next_state,e.recorded_at FROM support_intake_events e JOIN support_intake_requests r ON r.id=e.request_id WHERE r.requester_id=? AND r.id=? AND r.acknowledgement_code=? LIMIT 5',
];
const parameters=[[requester,code],[id,requester],[requester,id,code]];
const stored={
 id,requester_id:requester,acknowledgement_code:code,category:'custom_build_inquiry',
 routing_queue:'custom_builds',subject:'Fictional existing inquiry',state:'submitted',
 resolution_note:null,created_at:100,updated_at:100,closed_at:null
};
const history=[{action:'submitted',previous_state:null,next_state:'submitted',recorded_at:100}];
function fixture({lookup={id},read=stored}={}){
 const calls=[];
 const db={prepare(sql){
  const statement=sql.replace(/\s+/g,' ').trim();
  const index=calls.length;
  assert.equal(statement,query[index],'only the existing correlated read sequence');
  return {bind(...values){
   assert.deepEqual(values,parameters[index],'exact stored own-case lookup arguments');
   calls.push(statement);
   if(index===0)return {first:async()=>lookup};
   if(index===1)return {first:async()=>read};
   if(index===2)return {all:async()=>({success:true,results:history})};
   throw Error('unexpected read');
  }};
 }};
 const env={DB:db,TEST_SUPPORT_INTAKE:'enabled',APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:origin};
 const request=new Request(origin+'/api/support/requests/'+code,{method:'GET'});
 const identity={id:requester,emailVerified:true};
 const call=()=>handleCustomerSupport(request,env,identity,{
  readJson(){throw Error('GET must not read a body');},
  asJSON(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});}
 });
 return {call,calls};
}
test('matching existing private receipt and historical event still return the same sanitized case',async()=>{
 const f=fixture(),response=await f.call();
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{
  case:{acknowledgementCode:code,category:'custom_build_inquiry',subject:'Fictional existing inquiry',
   state:'submitted',createdAt:100,updatedAt:100,closedAt:null,resolutionNote:null,
   authorizesCharge:false,guaranteesDeadline:false,
   notice:'Submitting a support or custom build request does not authorize charges or guarantee a deadline.'},
  history:[{state:'submitted',recordedAt:100}]
 });
 assert.deepEqual(f.calls,query);
});
for(const [label,read] of [
 ['different valid acknowledgement code',{...stored,acknowledgement_code:'SV-SUP-00000002'}],
 ['different internal request id',{...stored,id:'fictional-intake-two'}]
])test('inconsistent readback: '+label+' is generic unavailable before history',async()=>{
 const f=fixture({read}),response=await f.call();
 assert.equal(response.status,503,'must not return a different receipt');
 assert.deepEqual(await response.json(),{error:'support_intake_receipt_unavailable'});
 assert.deepEqual(f.calls,query.slice(0,2),'no history read, requery or extra disclosure');
});
test('missing lookup or disappeared row retains existing ordinary not-found handling',async()=>{
 for(const [input,expected] of [[{lookup:null},query.slice(0,1)],[{read:null},query.slice(0,2)]]){
  const f=fixture(input),response=await f.call();
  assert.equal(response.status,404);
  assert.deepEqual(await response.json(),{error:'not_found'});
  assert.deepEqual(f.calls,expected);
 }
});
