// NONSHIPPING controlled-clock owner decision #1118300669397.
// This is a policy classification over explicit synthetic observations, not
// an authentication, retained-data read, private review route, restore, request
// submission, entitlement, deletion, renewal, or publishing implementation.
import {resolveLocalCalendarGrace} from './hosting-calendar-grace-policy.mjs';
import {evaluateRetention,reconcileRestoreAgainstTombstones} from '../../workers/application/retention.mjs';
import {evaluateConsentState} from '../../workers/application/privacy-lifecycle.mjs';
export const LOCAL_PRIVATE_RECOVERY_POLICY=Object.freeze({contract:'hosting-private-recovery-policy/v1',revision:'owner-8300669397',maximumRecoveryDays:30});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
const id=v=>typeof v==='string'&&v.length>=1&&v.length<=128&&!/[^A-Za-z0-9_.:-]/.test(v);
const result=(state,extra={})=>Object.freeze({state,privateReviewCandidate:false,supportReviewRequestCandidate:false,...extra});
const unavailable=()=>result('unavailable');
const publicId=v=>typeof v==='string'&&v.length>=16&&v.length<=96&&!/[^A-Za-z0-9_-]/.test(v);
const keys=['tenantId','currentOwnerId','invitationId','orderId','offerRevision','paidRevisionId','publicationGeneration','publishedRevisionId','publicId'];
const consentKeys=['version','granted','withdrawnAtMs','expiresAtMs'];
export function classifyLocalPrivateRecovery(input){
 try{
  if(!exact(input,['graceInput','policy','scope','observation']))return unavailable();
  const {graceInput,policy,scope,observation:o}=input;
  if(!exact(policy,['contract','revision','maximumRecoveryDays','recoveryDays'])||Object.keys(LOCAL_PRIVATE_RECOVERY_POLICY).some(k=>policy[k]!==LOCAL_PRIVATE_RECOVERY_POLICY[k])||
   !Number.isSafeInteger(policy.recoveryDays)||policy.recoveryDays<0||policy.recoveryDays>policy.maximumRecoveryDays)return unavailable();
  const grace=resolveLocalCalendarGrace(graceInput);
  if(grace.state==='unavailable')return unavailable();
  const {nowMs,publication:p}=graceInput;
  if(!exact(scope,keys)||keys.some(k=>k==='publicationGeneration'?(!Number.isSafeInteger(scope[k])||scope[k]<1):k==='publicId'?!publicId(scope[k]):!id(scope[k]))||
   ['invitationId','orderId','offerRevision','paidRevisionId'].some(k=>scope[k]!==p[k])||scope.publicationGeneration!==p.generation||scope.publishedRevisionId!==p.revisionId||scope.publicId!==p.publicId)return unavailable();
  // Trusted fixture observation must be current, same tenant / paid / live
  // publication tuple. A receipt, client role flag or guessed owner is not authority.
  if(!exact(o,['scope','verifiedOwnerId','observedAtMs','requiredConsentVersion','consentRecord','retentionState','tombstones','tombstoneInventoryComplete','withdrawn'])||
   !exact(o.scope,keys)||keys.some(k=>o.scope[k]!==scope[k])||o.verifiedOwnerId!==scope.currentOwnerId||o.observedAtMs!==nowMs||
   o.withdrawn!==false||o.tombstoneInventoryComplete!==true||!['confirmed-available','unknown','absent'].includes(o.retentionState)||!id(o.requiredConsentVersion)||
   !exact(o.consentRecord,consentKeys)||!id(o.consentRecord.version)||o.consentRecord.granted!==true||
   o.consentRecord.withdrawnAtMs!==null||!(o.consentRecord.expiresAtMs===null||stamp(o.consentRecord.expiresAtMs))||
   !evaluateConsentState({consentRecord:o.consentRecord,requiredConsentVersion:o.requiredConsentVersion,nowMs}).valid)return unavailable();
  if(!Array.isArray(o.tombstones)||o.tombstones.some(t=>!exact(t,['tenantId','service','recordId'])||!id(t.tenantId)||!id(t.recordId)||!['invitation','studio_proof','live_event','support_case','rsvp'].includes(t.service)))return unavailable();
  // Only existing D10 scoped suppression logic; do not restore any data.
  const record={tenantId:scope.tenantId,service:'invitation',recordId:scope.invitationId};
  if(reconcileRestoreAgainstTombstones({tenantId:scope.tenantId,restoredRecords:[record],tombstones:o.tombstones}).kept.length!==1)return unavailable();
  const start=grace.guestAccessEndsAtMs;
  if(policy.recoveryDays===0)return result('disabled');
  // D10 dry-run time arithmetic only. This is a *maximum private recovery
  // opportunity* deadline, not the actual invitation retention/deletion policy.
  const dry=evaluateRetention({service:'invitation',triggerAtMs:start,retentionDays:policy.recoveryDays,nowMs});
  const end=dry.deleteAfterMs;if(!stamp(end)||end<=start)return unavailable();
  if(nowMs<start)return result('not-started',{recoveryStartsAtMs:start,recoveryEndsAtMs:end});
  if(grace.state!=='expired'||grace.guestAccessible!==false)return unavailable();
  if(nowMs>=end)return result('window-ended',{recoveryStartsAtMs:start,recoveryEndsAtMs:end});
  if(o.retentionState==='absent')return result('retained-data-unavailable',{recoveryStartsAtMs:start,recoveryEndsAtMs:end});
  // A support review request may seek clarification when data is unknown; no
  // existing data or private access has been granted by this classification.
  return result(o.retentionState==='confirmed-available'?'review-window':'retention-unconfirmed',{
   recoveryStartsAtMs:start,recoveryEndsAtMs:end,privateReviewCandidate:o.retentionState==='confirmed-available',supportReviewRequestCandidate:true});
 }catch{return unavailable();}
}
