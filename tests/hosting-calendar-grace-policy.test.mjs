import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLocalCalendarGrace as resolve,LOCAL_CALENDAR_GRACE_POLICY as policy} from '../tools/rehearsal/hosting-calendar-grace-policy.mjs';
import {resolveHostingSoldTerm,HOSTING_SOLD_TERM_CONTRACT,FIRST_HOSTING_SUCCESS_CONTRACT} from '../workers/application/hosting-calendar-term.mjs';
import {MS_PER_DAY} from '../workers/application/hosting-lifecycle.mjs';
const off={state:'unavailable',guestAccessible:false};
function fixture(start=Date.parse('2024-02-28T18:45:00Z')){
 const scope={invitationId:'fixture-inv',orderId:'fixture-order',offerRevision:'standard-invitation:v1',paidRevisionId:'fixture-rev'};
 const soldTerm={contract:HOSTING_SOLD_TERM_CONTRACT,kind:'calendar-months',...scope,purchasedAtMs:start-1000,months:12,calendar:'Asia/Kolkata'};
 const firstSuccessReceipt={contract:FIRST_HOSTING_SUCCESS_CONTRACT,...scope,publishedRevisionId:'fixture-rev',receiptRef:'fixture-first',publicationGeneration:1,kind:'live',firstSuccessfulPublication:true,firstSucceededAtMs:start,artifactSha256:'a'.repeat(64)};
 const candidate=resolveHostingSoldTerm({soldTerm,existingActivation:null,firstSuccessReceipt});
 assert.equal(candidate.status,'activation-candidate');
 const existingActivation=candidate.activation;
 const publication={kind:'live',publicId:'fixture-public-id',generation:1,revisionId:'fixture-rev',paidEndsAtMs:existingActivation.expiresAtMs,...scope};
 return {soldTerm,existingActivation,publication,policy:{...policy},nowMs:start};
}
test('local 12 India calendar paid expiry remains fixed while explicitly authorized guest grace ends separately',()=>{
 const input=fixture(),paid=Date.parse('2025-02-27T18:45:00Z'),end=paid+15*MS_PER_DAY;
 assert.equal(input.existingActivation.expiresAtMs,paid);const before=JSON.stringify(input);
 for(const [nowMs,state,guestAccessible] of [[paid-1,'active',true],[paid,'grace',true],[end-1,'grace',true],[end,'expired',false],[end+1,'expired',false]]){
  const value=resolve({...input,nowMs});assert.deepEqual(value,{state,paidEndsAtMs:paid,guestAccessEndsAtMs:end,guestAccessible,policyRevision:policy.revision,graceDays:15});assert.ok(Object.isFrozen(value));
 }
 assert.equal(JSON.stringify(input),before);const repub={...input,publication:{...input.publication,generation:3,revisionId:'fixture-edited'},nowMs:paid};
 assert.deepEqual(resolve(repub),resolve({...input,nowMs:paid}));
});
test('local grace refuses missing/stale policy, unrecorded or legacy terms, contradictory or withdrawn publication and malformed timestamps',()=>{
 const x=fixture();const p=x.publication,a=x.existingActivation;
 for(const bad of [null,{...x,extra:true},{...x,policy:null},{...x,policy:{...policy,revision:'other'}},{...x,policy:{...policy,graceDays:16}},{...x,policy:{...policy,graceDays:'15'}},{...x,policy:{...policy,extra:true}},{...x,existingActivation:null},{...x,existingActivation:{...a,expiresAtMs:a.expiresAtMs+1}},{...x,soldTerm:{contract:HOSTING_SOLD_TERM_CONTRACT,kind:'legacy-days',invitationId:x.soldTerm.invitationId,orderId:x.soldTerm.orderId,offerRevision:null,paidRevisionId:x.soldTerm.paidRevisionId,purchasedAtMs:null,days:365,expiresAtMs:a.expiresAtMs},existingActivation:null},{...x,publication:null},{...x,publication:{...p,kind:'tombstone'}},{...x,publication:{...p,kind:'unavailable'}},{...x,publication:{...p,invitationId:'other'}},{...x,publication:{...p,orderId:'other'}},{...x,publication:{...p,offerRevision:'other'}},{...x,publication:{...p,paidRevisionId:'other'}},{...x,publication:{...p,revisionId:'other'}},{...x,publication:{...p,generation:0}},{...x,publication:{...p,publicId:'short'}},{...x,publication:{...p,publicId:'fixture-public-id\n'}},{...x,publication:{...p,generation:3,revisionId:'fixture-edited\n'}},{...x,publication:{...p,paidEndsAtMs:p.paidEndsAtMs+1}},{...x,nowMs:x.nowMs-1},{...x,nowMs:NaN},{...x,nowMs:8640000000000001}])assert.deepEqual(resolve(bad),off);
 // Paid term is still within JS date range, but 15-day grace exceeds it.
 const edge=fixture(Date.UTC(275759,7,31));assert.ok(edge.existingActivation.expiresAtMs<=8640000000000000);assert.ok(edge.existingActivation.expiresAtMs+15*MS_PER_DAY>8640000000000000);assert.deepEqual(resolve(edge),off);
});
