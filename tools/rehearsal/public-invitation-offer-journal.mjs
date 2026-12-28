// Unmounted local Node contract rehearsal only. This is not a publisher,
// persistence adapter, grant, price configuration, checkout or hosted route.
// The caller must separately establish trusted selection/authority and durable
// atomic publication, cache and withdrawal semantics before any activation.
import {types} from 'node:util';
import {projectPublicInvitationOffer} from './public-invitation-offer-projection.mjs';

const journals=new WeakSet(); // issued in-process state only; not an authority check
const termsKeys=['currency','sellingAmountPaisa','referenceAmountPaisa','hostingCalendarMonths','hostingStartBasis','advertisedTotalTaxInclusive'];
const baseKeys=['action','expectedVersion','operationId'];
const unavailable=Object.freeze({state:'unavailable'});
const positive=v=>Number.isSafeInteger(v)&&v>0;
const offerId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,46}$/.exec(v)?.[0]===v;
const operationId=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;

// Exact plain enumerable data properties; never access a caller getter/trap.
function readExact(input,keys){
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return null;
 const proto=Object.getPrototypeOf(input);
 if(proto!==Object.prototype&&proto!==null)return null;
 const own=Reflect.ownKeys(input);
 if(own.length!==keys.length||!keys.every(k=>own.includes(k)))return null;
 const copy=Object.create(null);
 for(const key of keys){
  const desc=Object.getOwnPropertyDescriptor(input,key);
  if(!desc||!Object.hasOwn(desc,'value')||desc.enumerable!==true)return null;
  copy[key]=desc.value;
 }
 return copy;
}
function issue(id,entries){
 const journal=Object.freeze({offerId:id,entries:Object.freeze(entries)});
 journals.add(journal);return journal;
}
export function createPublicOfferJournal(id){
 return offerId(id)?issue(id,[]):null;
}
const validJournal=j=>j!==null&&typeof j==='object'&&!types.isProxy(j)&&journals.has(j);
const pointer=entry=>Object.freeze({state:entry.state,offerId:entry.offerId,version:entry.version});
const last=j=>j.entries.at(-1)??null;
export function currentPublicOfferPointer(journal){
 if(!validJournal(journal))return null;
 const entry=last(journal);return entry?pointer(entry):null;
}
export function readCurrentPublicOffer(journal){
 if(!validJournal(journal))return unavailable;
 const entry=last(journal);
 if(!entry||entry.state!=='published')return unavailable;
 return projectPublicInvitationOffer(entry.snapshot,pointer(entry));
}
const fail=(journal,error)=>Object.freeze({ok:false,error,journal});
const success=(journal,entry,replayed)=>Object.freeze({ok:true,journal,receipt:Object.freeze({version:entry.version,state:entry.state,replayed})});

/** Deterministic in-process compare-and-append with immutable states.
 * Only previously issued journals are accepted; this is not persistence or an
 * authentication boundary. Commands are explicit local selections of public
 * scalars. No private draft, identity, actor or approval payload is accepted.
 * Replay returns the original receipt, never changes the current pointer.
 */
export function reducePublicOfferPublication(journal,command){
 if(!validJournal(journal))return fail(null,'invalid_journal');
 try{
  // Read the fixed shape without evaluating any caller getter. The two allowed
  // commands differ only by the exact terms object for explicit publication.
  const publish=readExact(command,[...baseKeys,'terms']);
  const c=publish??readExact(command,baseKeys);
  if(!c||!operationId(c.operationId)||!Number.isSafeInteger(c.expectedVersion)||c.expectedVersion<0||
     c.expectedVersion>=Number.MAX_SAFE_INTEGER||
     (publish?c.action!=='publish':c.action!=='withdraw'))return fail(journal,'invalid_command');
  const version=c.expectedVersion+1;
  let snapshot=null,fingerprint;
  if(publish){
   const t=readExact(c.terms,termsKeys);
   if(!t||!positive(t.sellingAmountPaisa)||
      !(t.referenceAmountPaisa===null||positive(t.referenceAmountPaisa))||
      t.currency!=='INR'||t.hostingCalendarMonths!==12||
      t.hostingStartBasis!=='first-successful-publication'||t.advertisedTotalTaxInclusive!==true)
    return fail(journal,'invalid_terms');
   // Same selling/reference is a valid explicit input; the public projection
   // must show no reference in that case, never drop the valid selling amount.
   snapshot=Object.freeze({contract:'public-invitation-offer/v1',state:'published',offerId:journal.offerId,version,
    currency:t.currency,sellingAmountPaisa:t.sellingAmountPaisa,
    referenceAmountPaisa:t.referenceAmountPaisa===t.sellingAmountPaisa?null:t.referenceAmountPaisa,
    hostingCalendarMonths:t.hostingCalendarMonths,hostingStartBasis:t.hostingStartBasis,
    advertisedTotalTaxInclusive:t.advertisedTotalTaxInclusive});
   if(projectPublicInvitationOffer(snapshot,pointer(snapshot)).state!=='available')return fail(journal,'invalid_terms');
   // Fingerprint the original scalar selection (equal and null are distinct
   // commands even though their safe public projection is identical).
   fingerprint=JSON.stringify([c.action,c.expectedVersion,...termsKeys.map(k=>t[k])]);
  }else fingerprint=JSON.stringify([c.action,c.expectedVersion]);
  const earlier=journal.entries.find(e=>e.operationId===c.operationId);
  if(earlier)return earlier.fingerprint===fingerprint?success(journal,earlier,true):fail(journal,'operation_conflict');
  const current=last(journal);
  if((current?.version??0)!==c.expectedVersion)return fail(journal,'version_conflict');
  if(!publish&&current?.state!=='published')return fail(journal,'not_published');
  const entry=Object.freeze({offerId:journal.offerId,version,state:publish?'published':'withdrawn',
   operationId:c.operationId,fingerprint,snapshot});
  const next=issue(journal.offerId,[...journal.entries,entry]);
  return success(next,entry,false);
 }catch{return fail(journal,'invalid_command');}
}
