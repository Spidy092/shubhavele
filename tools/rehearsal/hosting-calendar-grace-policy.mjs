// NONSHIPPING fixed owner-decision fixture only. No live policy reader, writer or grant.
import {resolveHostingSoldTerm} from '../../workers/application/hosting-calendar-term.mjs';
import {evaluateHostingState,MS_PER_DAY} from '../../workers/application/hosting-lifecycle.mjs';
export const LOCAL_CALENDAR_GRACE_POLICY=Object.freeze({contract:'hosting-calendar-grace-policy/v1',revision:'owner-8299948189',graceDays:15});
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
const opaque=v=>typeof v==='string'&&v.length>=1&&v.length<=128&&!/[^A-Za-z0-9_.:-]/.test(v);
const publicId=v=>typeof v==='string'&&v.length>=16&&v.length<=96&&!/[^A-Za-z0-9_-]/.test(v);
const scopeKeys=['invitationId','orderId','offerRevision','paidRevisionId'];
const unavailable=()=>Object.freeze({state:'unavailable',guestAccessible:false});
export function resolveLocalCalendarGrace(input){
 try{
  if(!exact(input,['soldTerm','existingActivation','publication','policy','nowMs']))return unavailable();
  const {soldTerm,existingActivation,publication:p,policy,nowMs}=input;
  if(!exact(policy,['contract','revision','graceDays'])||Object.keys(LOCAL_CALENDAR_GRACE_POLICY).some(k=>policy[k]!==LOCAL_CALENDAR_GRACE_POLICY[k])||!stamp(nowMs))return unavailable();
  const term=resolveHostingSoldTerm({soldTerm,existingActivation,firstSuccessReceipt:null});
  if(term.status!=='recorded'||term.activation.soldTerm.months!==12||term.activation.soldTerm.calendar!=='Asia/Kolkata')return unavailable();
  const act=term.activation,paid=act.expiresAtMs,first=act.firstSuccess;
  if(!exact(p,['kind','publicId','generation','revisionId','paidEndsAtMs',...scopeKeys])||p.kind!=='live'||!publicId(p.publicId)||!Number.isSafeInteger(p.generation)||p.generation<first.publicationGeneration||!opaque(p.revisionId)||scopeKeys.some(k=>p[k]!==act.soldTerm[k])||p.paidEndsAtMs!==paid||nowMs<first.firstSucceededAtMs||(p.generation===first.publicationGeneration&&p.revisionId!==first.publishedRevisionId))return unavailable();
  const cutoff=paid+policy.graceDays*MS_PER_DAY;
  if(!stamp(paid)||!stamp(cutoff)||cutoff<=paid)return unavailable();
  const lifecycle=evaluateHostingState({expiresAtMs:paid,graceDays:policy.graceDays,nowMs});
  if(lifecycle.graceEndsAtMs!==cutoff)return unavailable();
  return Object.freeze({state:lifecycle.state,paidEndsAtMs:paid,guestAccessEndsAtMs:cutoff,guestAccessible:lifecycle.guestAccessible,policyRevision:policy.revision,graceDays:policy.graceDays});
 }catch{return unavailable();}
}
