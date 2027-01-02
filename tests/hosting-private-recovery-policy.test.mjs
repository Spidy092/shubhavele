import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyLocalPrivateRecovery as classify,LOCAL_PRIVATE_RECOVERY_POLICY as policy} from '../tools/rehearsal/hosting-private-recovery-policy.mjs';
import {LOCAL_CALENDAR_GRACE_POLICY as gracePolicy} from '../tools/rehearsal/hosting-calendar-grace-policy.mjs';
import {resolveHostingSoldTerm,HOSTING_SOLD_TERM_CONTRACT,FIRST_HOSTING_SUCCESS_CONTRACT} from '../workers/application/hosting-calendar-term.mjs';
import {MS_PER_DAY as day} from '../workers/application/hosting-lifecycle.mjs';
const off={state:'unavailable',privateReviewCandidate:false,supportReviewRequestCandidate:false};
function fixture({start=Date.parse('2024-02-28T18:45:00Z'),recoveryDays=30}={}){
 const paidScope={invitationId:'fixture-inv',orderId:'fixture-order',offerRevision:'standard-invitation:v1',paidRevisionId:'fixture-rev'};
 const soldTerm={contract:HOSTING_SOLD_TERM_CONTRACT,kind:'calendar-months',...paidScope,purchasedAtMs:start-1000,months:12,calendar:'Asia/Kolkata'};
 const firstSuccessReceipt={contract:FIRST_HOSTING_SUCCESS_CONTRACT,...paidScope,publishedRevisionId:'fixture-rev',receiptRef:'fixture-first',publicationGeneration:1,kind:'live',firstSuccessfulPublication:true,firstSucceededAtMs:start,artifactSha256:'a'.repeat(64)};
 const candidate=resolveHostingSoldTerm({soldTerm,existingActivation:null,firstSuccessReceipt});
 assert.equal(candidate.status,'activation-candidate');
 const existingActivation=candidate.activation,paid=existingActivation.expiresAtMs,cutoff=paid+15*day;
 const publication={kind:'live',publicId:'fixture-public-id',generation:1,revisionId:'fixture-rev',paidEndsAtMs:paid,...paidScope};
 const scope={tenantId:'fixture-tenant',currentOwnerId:'fixture-current-owner',...paidScope,publicationGeneration:1,publishedRevisionId:'fixture-rev',publicId:publication.publicId};
 const graceInput={soldTerm,existingActivation,publication,policy:{...gracePolicy},nowMs:paid};
 const observation={scope:{...scope},verifiedOwnerId:scope.currentOwnerId,observedAtMs:paid,requiredConsentVersion:'fictional-consent-v1',consentRecord:{version:'fictional-consent-v1',granted:true,withdrawnAtMs:null,expiresAtMs:null},retentionState:'confirmed-available',tombstones:[],tombstoneInventoryComplete:true,withdrawn:false};
 const base={graceInput,policy:{...policy,recoveryDays},scope,observation};
 return {base,paid,cutoff,end:cutoff+recoveryDays*day};
}
const at=(input,nowMs)=>({...input,graceInput:{...input.graceInput,nowMs},observation:{...input.observation,observedAtMs:nowMs}});
const observe=(input,delta)=>({...input,observation:{...input.observation,...delta}});
test('private recovery starts at final guest cutoff, not paid expiry, and ends at explicit maximum',()=>{
 const {base,paid,cutoff,end}=fixture(),original=JSON.stringify(base);
 assert.equal(paid,Date.parse('2025-02-27T18:45:00Z'));
 for(const [time,state,candidate] of [[paid-1,'not-started',false],[paid,'not-started',false],[cutoff-1,'not-started',false],[cutoff,'review-window',true],[end-1,'review-window',true],[end,'window-ended',false],[end+1,'window-ended',false]]){
  const r=classify(at(base,time));
  assert.deepEqual(r,{state,privateReviewCandidate:candidate,supportReviewRequestCandidate:candidate,recoveryStartsAtMs:cutoff,recoveryEndsAtMs:end});
  assert.ok(Object.isFrozen(r));assert.equal(JSON.stringify(base),original);
 }
 for(const n of [1,7,29,30]){
  const f=fixture({recoveryDays:n});assert.equal(classify(at(f.base,f.cutoff)).recoveryEndsAtMs,f.cutoff+n*day);
  assert.equal(classify(at(f.base,f.cutoff+n*day)).state,'window-ended');
 }
 const disabled=fixture({recoveryDays:0});assert.deepEqual(classify(at(disabled.base,disabled.cutoff)),{...off,state:'disabled'});
});
test('missing/stale policy, time overflow, legacy or withdrawn publication and scope/consent/tombstone mismatch fail closed',()=>{
 const f=fixture(),x=at(f.base,f.cutoff),p=x.graceInput.publication;
 const bad=[
  null,{...x,extra:true},{...x,policy:null},{...x,policy:{...policy}},{...x,policy:{...x.policy,revision:'stale'}},
  {...x,policy:{...x.policy,maximumRecoveryDays:31}},
  ...[-1,31,1.5,'30',NaN,null].map(recoveryDays=>({...x,policy:{...x.policy,recoveryDays}})),
  ...['tombstone','unavailable'].map(kind=>({...x,graceInput:{...x.graceInput,publication:{...p,kind}}})),
  {...x,graceInput:{...x.graceInput,policy:null}},{...x,graceInput:{...x.graceInput,existingActivation:null}},
  {...x,graceInput:{...x.graceInput,existingActivation:null,soldTerm:{contract:HOSTING_SOLD_TERM_CONTRACT,kind:'legacy-days',invitationId:p.invitationId,orderId:p.orderId,offerRevision:null,paidRevisionId:p.paidRevisionId,purchasedAtMs:null,days:365,expiresAtMs:p.paidEndsAtMs}}},
  {...x,graceInput:{...x.graceInput,publication:{...p,publicId:'different-fixture-public-id'}}},
  {...x,scope:{...x.scope,invitationId:'other-inv'}},{...x,scope:{...x.scope,publicationGeneration:2}},{...x,scope:{...x.scope,publicId:'different-fixture-public-id'}},
  observe(x,{verifiedOwnerId:'other-owner'}),observe(x,{scope:{...x.scope,currentOwnerId:'prior-owner'}}),
  observe(x,{scope:{...x.scope,tenantId:'other-tenant'}}),observe(x,{scope:{...x.scope,orderId:'other-order'}}),
  observe(x,{scope:{...x.scope,publicationGeneration:0}}),observe(x,{scope:{...x.scope,publicId:'different-fixture-public-id'}}),observe(x,{observedAtMs:f.cutoff-1}),observe(x,{withdrawn:true}),
  observe(x,{requiredConsentVersion:'different'}),observe(x,{consentRecord:null}),
  ...[{granted:false},{withdrawnAtMs:f.cutoff},{expiresAtMs:f.cutoff},{expiresAtMs:'later'}].map(change=>observe(x,{consentRecord:{...x.observation.consentRecord,...change}})),
  observe(x,{tombstoneInventoryComplete:false}),observe(x,{tombstones:null}),observe(x,{tombstones:[{tenantId:x.scope.tenantId,service:'invitation',recordId:x.scope.invitationId}]}),
  observe(x,{tombstones:[{tenantId:x.scope.tenantId,service:'unknown',recordId:x.scope.invitationId}]}),observe(x,{retentionState:null}),
 ];
 for(const [i,input] of bad.entries())assert.deepEqual(classify(input),off,'invalid case '+i);
 const e=fixture({start:Date.UTC(275759,7,15)});
 assert.ok(e.cutoff<=8640000000000000);assert.ok(e.end>8640000000000000);assert.deepEqual(classify(at(e.base,e.cutoff)),off);
 // Version and scope of unrelated records cannot suppress current invitation.
 for(const tombstones of [[{tenantId:'other-tenant',service:'invitation',recordId:x.scope.invitationId}],[{tenantId:x.scope.tenantId,service:'rsvp',recordId:x.scope.invitationId}],[{tenantId:x.scope.tenantId,service:'invitation',recordId:'other-inv'}]]){
  assert.deepEqual(classify(observe(x,{tombstones})),classify(x));
 }
});
test('private review is never inferred from timing and support-only uncertainty never claims retained data',()=>{
 const f=fixture(),x=at(f.base,f.cutoff);
 const deadline={recoveryStartsAtMs:f.cutoff,recoveryEndsAtMs:f.end};
 assert.deepEqual(classify(observe(x,{retentionState:'unknown'})),{...off,state:'retention-unconfirmed',supportReviewRequestCandidate:true,...deadline});
 assert.deepEqual(classify(observe(x,{retentionState:'absent'})),{...off,state:'retained-data-unavailable',...deadline});
 assert.deepEqual(classify(observe(at(x,f.end),{retentionState:'unknown'})),{...off,state:'window-ended',...deadline});
 for(const state of [classify(x),classify(observe(x,{retentionState:'unknown'})),classify(observe(x,{retentionState:'absent'}))]){
  for(const field of ['guestAccessible','canPublish','canRestore','retainedData','deleteAfterMs','eligibleForDeletion','canRenew','charge','entitlement','role','permission','publicUrl','record','caseId'])assert.equal(Object.hasOwn(state,field),false);
 }
});
