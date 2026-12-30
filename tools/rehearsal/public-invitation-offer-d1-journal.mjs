// Unmounted disposable local Node/D1 rehearsal only. No product import,
// HTTP route, pricing authority, actual publisher, grant or checkout.
import {types} from 'node:util';
import {createPublicOfferJournal,reducePublicOfferPublication} from './public-invitation-offer-journal.mjs';
import {projectPublicInvitationOffer} from './public-invitation-offer-projection.mjs';

const baseKeys=['action','expectedVersion','operationId'];
const termsKeys=['currency','sellingAmountPaisa','referenceAmountPaisa','hostingCalendarMonths','hostingStartBasis','advertisedTotalTaxInclusive'];
const columns='offer_id,version,state,operation_id,fingerprint,currency,selling_amount_paisa,reference_amount_paisa,hosting_calendar_months,hosting_start_basis,advertised_total_tax_inclusive';
const latest='SELECT '+columns+' FROM local_public_offer_journal WHERE offer_id=? ORDER BY version DESC LIMIT 1';
const unavailable=Object.freeze({state:'unavailable'});
const id=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,46}$/.exec(v)?.[0]===v;
const operation=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const fail=error=>Object.freeze({ok:false,error});
const gate=env=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEST_PUBLIC_OFFER_JOURNAL_D1==='enabled';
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
function selection(offerId,input){
 const pub=readExact(input,[...baseKeys,'terms']),c=pub??readExact(input,baseKeys);
 if(!c||!operation(c.operationId)||!Number.isSafeInteger(c.expectedVersion)||c.expectedVersion<0||c.expectedVersion>=Number.MAX_SAFE_INTEGER||
   (pub?c.action!=='publish':c.action!=='withdraw'))return fail('invalid_command');
 const version=c.expectedVersion+1;
 if(!pub)return {ok:true,...c,version,state:'withdrawn',fingerprint:JSON.stringify([c.action,c.expectedVersion]),values:[null,null,null,null,null,null]};
 const terms=readExact(c.terms,termsKeys);
 if(!terms)return fail('invalid_terms');
 // Reuse the exact pure local journal's selected-term validation and normalization.
 // Only the scratch version is zero; the real offer/version CAS is in D1 below.
 const checked=reducePublicOfferPublication(createPublicOfferJournal(offerId),{action:'publish',expectedVersion:0,operationId:c.operationId,terms});
 if(!checked.ok)return fail('invalid_terms');
 const s=checked.journal.entries[0].snapshot;
 return {ok:true,...c,version,state:'published',fingerprint:JSON.stringify([c.action,c.expectedVersion,...termsKeys.map(k=>terms[k])]),
  values:[s.currency,s.sellingAmountPaisa,s.referenceAmountPaisa,s.hostingCalendarMonths,s.hostingStartBasis,1]};
}
const reconciliationUnavailable=Object.freeze({status:'unavailable'});
const reconciliationConflict=reason=>Object.freeze({status:'conflict',reason});
const reconciliationAbsent=Object.freeze({status:'not-recorded'});
const valueColumns=['currency','selling_amount_paisa','reference_amount_paisa','hosting_calendar_months','hosting_start_basis','advertised_total_tax_inclusive'];
// Durable reads must match one canonical immutable ledger record, including
// its raw (not merely projected) command fingerprint and normalized columns.
function validStoredRow(row,offerId){
 if(!row||row.offer_id!==offerId||!operation(row.operation_id)||!Number.isSafeInteger(row.version)||row.version<1||typeof row.fingerprint!=='string')return false;
 try{
  const f=JSON.parse(row.fingerprint);
  if(!Array.isArray(f)||!['publish','withdraw'].includes(f[0])||f.length!==(f[0]==='publish'?8:2))return false;
  const command={action:f[0],expectedVersion:f[1],operationId:row.operation_id,
   ...(f[0]==='publish'?{terms:Object.fromEntries(termsKeys.map((k,i)=>[k,f[i+2]]))}:{})};
  const c=selection(offerId,command);
  return c.ok&&c.version===row.version&&c.state===row.state&&c.fingerprint===row.fingerprint&&
   valueColumns.every((k,i)=>row[k]===c.values[i]);
 }catch{return false;}
}
function receipt(row,replayed){return Object.freeze({ok:true,receipt:Object.freeze({version:row.version,state:row.state,replayed})});}
function projection(row,offerId){
 if(!row||row.offer_id!==offerId||row.state!=='published')return unavailable;
 const pointer={state:'published',offerId,version:row.version};
 const snapshot={contract:'public-invitation-offer/v1',...pointer,currency:row.currency,
  sellingAmountPaisa:row.selling_amount_paisa,referenceAmountPaisa:row.reference_amount_paisa,
  hostingCalendarMonths:row.hosting_calendar_months,hostingStartBasis:row.hosting_start_basis,
  advertisedTotalTaxInclusive:row.advertised_total_tax_inclusive===1};
 return projectPublicInvitationOffer(snapshot,pointer);
}
/** Local fixture capability only. No caller-supplied proof, actor, authority
 * or private draft reader. Keep this module outside product runtime imports.
 */
export function createLocalPublicOfferJournalStore(env){
 if(!gate(env)||!env.DB?.batch||!env.DB?.prepare)return null;
 const db=env.DB;
 return Object.freeze({
  async apply(offerId,command){
   if(!gate(env))return fail('unavailable');
   if(!id(offerId))return fail('invalid_offer');
   try{
    const c=selection(offerId,command);if(!c.ok)return c;
    // Single conditional insert and same-batch operation/current observations.
    // SQL trigger independently fences sequential versions and withdraw successor.
    // Retry is scoped to this offer; no other offer's operation is queried.
    const insert=db.prepare(`INSERT INTO local_public_offer_journal(${columns})
      SELECT ?,?,?,?,?,?,?,?,?,?,?
      WHERE COALESCE((SELECT MAX(version) FROM local_public_offer_journal WHERE offer_id=?),0)=?
      AND NOT EXISTS(SELECT 1 FROM local_public_offer_journal WHERE offer_id=? AND operation_id=?)
      AND (?='published' OR EXISTS(SELECT 1 FROM local_public_offer_journal WHERE offer_id=? AND version=? AND state='published'))
      RETURNING ${columns}`).bind(offerId,c.version,c.state,c.operationId,c.fingerprint,...c.values,
       offerId,c.expectedVersion,offerId,c.operationId,c.state,offerId,c.expectedVersion);
    const [w,op,current]=await db.batch([insert,
     db.prepare('SELECT '+columns+' FROM local_public_offer_journal WHERE offer_id=? AND operation_id=?').bind(offerId,c.operationId),
     db.prepare(latest).bind(offerId)]);
    if(!w.success||!op.success||!current.success||w.results.length>1||op.results.length>1||current.results.length>1)return fail('unavailable');
    const saved=op.results[0],head=current.results[0];
    if(saved){
     if(saved.offer_id!==offerId||saved.operation_id!==c.operationId||saved.fingerprint!==c.fingerprint||
      saved.version!==c.version||saved.state!==c.state)return fail('operation_conflict');
     // Do not accept a malformed insert acknowledgement as a recorded action.
     if(w.results.length===1&&(w.results[0].offer_id!==saved.offer_id||w.results[0].version!==saved.version||w.results[0].operation_id!==saved.operation_id))return fail('unavailable');
     return receipt(saved,w.results.length===0);
    }
    if(w.results.length!==0)return fail('unavailable');
    if((head?.version??0)!==c.expectedVersion)return fail('version_conflict');
    if(c.state==='withdrawn'&&head?.state!=='published')return fail('not_published');
    return fail('unavailable');
   }catch{return fail('unavailable');}
  },
  // Advisory reconciliation only. Unknown response cannot authorize a retry.
  // A recorded historical operation is not evidence its version remains current.
  async reconcile(offerId,command){
   if(!gate(env)||!id(offerId)||typeof db.withSession!=='function')return reconciliationUnavailable;
   try{
    const c=selection(offerId,command);if(!c.ok)return reconciliationUnavailable;
    const primary=db.withSession('first-primary');
    // Read operation and head in the same native transaction, never use a
    // prior cached receipt or fallback binding after a primary read failure.
    const [op,current]=await primary.batch([
     primary.prepare('SELECT '+columns+' FROM local_public_offer_journal WHERE offer_id=? AND operation_id=?').bind(offerId,c.operationId),
     primary.prepare(latest).bind(offerId)]);
    if(!op?.success||!current?.success||!Array.isArray(op.results)||!Array.isArray(current.results)||op.results.length>1||current.results.length>1)return reconciliationUnavailable;
    const saved=op.results[0],head=current.results[0];
    if((saved&&!validStoredRow(saved,offerId))||(head&&!validStoredRow(head,offerId)))return reconciliationUnavailable;
    if(saved){
     if(saved.operation_id!==c.operationId||!head||head.version<saved.version||
      (head.version===saved.version&&(head.operation_id!==saved.operation_id||head.fingerprint!==saved.fingerprint))||
      (head.version>saved.version&&head.operation_id===saved.operation_id))return reconciliationUnavailable;
     if(saved.fingerprint!==c.fingerprint||saved.version!==c.version||saved.state!==c.state)return reconciliationConflict('operation_conflict');
     return Object.freeze({status:'recorded',receipt:receipt(saved,true).receipt,current:head.version===saved.version});
    }
    if(head?.operation_id===c.operationId)return reconciliationUnavailable;
    if((head?.version??0)!==c.expectedVersion)return reconciliationConflict('version_conflict');
    if(c.state==='withdrawn'&&head?.state!=='published')return reconciliationConflict('not_published');
    // Absent at this observation and compatible with the current CAS only.
    // The caller must freshly revalidate authority and the actual apply still
    // needs to win its independent CAS; this response grants neither.
    return reconciliationAbsent;
   }catch{return reconciliationUnavailable;}
  },
  async readCurrent(offerId){
   if(!gate(env)||!id(offerId))return unavailable;
   try{
    // For a sessions-capable D1 binding read latest on primary, not an old pair.
    const primary=typeof db.withSession==='function'?db.withSession('first-primary'):db;
    const row=await primary.prepare(latest).bind(offerId).first();
    return projection(row,offerId);
   }catch{return unavailable;}
  }
 });
}
