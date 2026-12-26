import test from 'node:test';
import assert from 'node:assert/strict';
import {rehearse} from './agent3-wave5-rehearsal.mjs';

const scope={tenantId:'a',service:'rsvp',recordId:'one'};
const record=Object.freeze({...scope,triggerAtMs:0,subjectId:'customer',actorId:'customer',
  purpose:'attendance',policyVersion:'v1',generation:1,revisionId:'r',roleVersion:'1'});
const policy={...scope,version:'v1',purpose:'attendance',retentionDays:2}; // synthetic boundary only
const authority={...record,complete:true,tombstones:[],live:true,revoked:false,
  directAuthority:true,consent:'granted',hold:false};
const run=(changes={},p=policy,time=0)=>rehearse(record,{...authority,...changes},p,time);
test('A3-01 unset policy and exact review boundary',()=>{
  for(const p of [null,{}, {...policy,retentionDays:null},{...policy,tenantId:'b'}]){
    const r=run({},p,999999999);
    assert.equal(r.state,'policy-unset');
    assert.ok(!r.visible && !r.deletionReview);
  }
  const expiry=policy.retentionDays*86400000;
  assert.ok(run({},policy,expiry-1).visible);
  assert.ok(run({},policy,expiry).deletionReview);
  for(const hold of [undefined,true]) assert.ok(!run({hold},policy,expiry).deletionReview);
});
test('A3-02 restored publication, consent and role must still match',()=>{
  for(const changes of [{live:false},{generation:2},{revisionId:'other'},{consent:null},{withdrawnAtMs:0},{expiresAtMs:0},
    {consent:'withdrawn'},{purpose:'other'},{policyVersion:'v2'},{roleVersion:'2'},
    {revoked:true},{directAuthority:false,association:true,paid:true},{subjectId:'other'},
    {tenantId:'b'},{complete:false},{tombstones:[null]}]) assert.equal(run(changes).visible,false);
});
test('A3-03 no cross-service or cross-tenant suppression, receipt survives',()=>{
  assert.ok(run({tombstones:[{...scope,tenantId:'b'},{...scope,service:'guestbook'}]}).visible);
  const receipt=Object.freeze({caseNumber:'fiction',termEnd:42});
  const r=run({receipt,tombstones:[scope]});
  assert.ok(r.suppressed && !r.visible && r.preserveReceipt);
  assert.deepEqual(receipt,{caseNumber:'fiction',termEnd:42});
  assert.ok(!JSON.stringify(r).includes('fiction'));
});
test('A3-04 a support reference cannot replace current requester authority',()=>{
  const s={...record,service:'support_case',caseNumber:'fiction'};
  const check=changes=>rehearse(s,{...authority,...s,...changes},{...policy,service:s.service},0).visible;
  assert.ok(check({}));
  assert.ok(!check({directAuthority:false}));
  assert.ok(!check({actorId:'b'}));
});
test('A3-07 RSVP descriptive copy_classes_json maps strictly to retention.mjs 5-state enum',async()=>{
  const {mapRsvpCopyStatusToRetentionStates,buildPrivacyLifecycleManifest}=await import('../workers/application/privacy-lifecycle.mjs');
  const raw=JSON.stringify({
    original:{status:'deleted_in_primary_db',at:100},
    derivative:{status:'no_rsvp_public_html_derivative',at:100},
    cache:{status:'pending_verification',at:null},
    log:{status:'pending_verification_no_pii_logged',at:null},
    backup:{status:'protected_by_restore_tombstone_fence',at:100},
  });
  const mapped=mapRsvpCopyStatusToRetentionStates(raw);
  assert.deepEqual(mapped,{
    original:'deleted',derivative:'absent',cache:'pending-deletion',
    log:'pending-deletion',backup:'backup-tombstoned',
  });
  const [rec]=buildPrivacyLifecycleManifest([{
    recordId:'t1',tenantId:'a',service:'rsvp',actor:'owner-a',purpose:'attendance',
    consentVersion:'v1',retentionTrigger:'consent_withdrawal',withdrawnAtMs:100,
    accessRevokedAtMs:100,copyStates:mapped,recordedAtMs:100,
  }]);
  assert.equal(rec.copyStates.original,'deleted');
  assert.equal(rec.copyStates.backup,'backup-tombstoned');
  assert.equal(rec.complete,false);
  assert.throws(()=>mapRsvpCopyStatusToRetentionStates({original:{status:'unknown'}}),RangeError);
  assert.throws(()=>mapRsvpCopyStatusToRetentionStates(null),RangeError);
});
