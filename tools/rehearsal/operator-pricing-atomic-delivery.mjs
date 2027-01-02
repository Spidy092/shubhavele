// NONSHIPPING disposable fixture only. The private atomic decision is already
// committed; this module is not an authority checker or a public writer API.
// No HTTP route, actual roles, real publisher, provider or live configuration.
import {createLocalPublicOfferJournalStore} from './public-invitation-offer-d1-journal.mjs';
import {projectPublicInvitationOffer} from './public-invitation-offer-projection.mjs';

const gate=env=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&
 env.TEST_OPERATOR_PRICING_ATOMIC_DECISION==='enabled'&&
 env.TEST_PUBLIC_OFFER_JOURNAL_D1==='enabled'&&env.TEST_OPERATOR_PRICING_ATOMIC_DELIVERY==='enabled'&&
 env.TEAM_TEST_ONLY!=='true';
const hosted=new Set(['standard-invitation','premium-invitation','signature-invitation']);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const fail=error=>Object.freeze({ok:false,error});
const unavailable=()=>fail('unavailable');
const cols='offer_id,version,action,currency,selling_amount_paisa,reference_amount_paisa,hosting_calendar_months,hosting_start_basis,advertised_total_tax_inclusive';
const termKeys=['currency','selling_amount_paisa','reference_amount_paisa','hosting_calendar_months','hosting_start_basis','advertised_total_tax_inclusive'];
function safeSnapshot(row,offerId){
 if(!row||row.offer_id!==offerId||row.action!=='publish'||!positive(row.version))return null;
 const pointer={state:'published',offerId,version:row.version};
 const snapshot={contract:'public-invitation-offer/v1',...pointer,
  currency:row.currency,sellingAmountPaisa:row.selling_amount_paisa,referenceAmountPaisa:row.reference_amount_paisa,
  hostingCalendarMonths:row.hosting_calendar_months,hostingStartBasis:row.hosting_start_basis,
  advertisedTotalTaxInclusive:row.advertised_total_tax_inclusive===1};
 const value=projectPublicInvitationOffer(snapshot,pointer);
 return value.state==='available'?{pointer,snapshot,value}:null;
}
function bound(env,offerId){
 if(!gate(env)||!hosted.has(offerId))return null;
 const privateDB=env.ATOMIC_PRICING_AUTHORITY,publicDB=env.PUBLIC_OFFER_JOURNAL;
 if(!privateDB||!publicDB||privateDB===publicDB||typeof privateDB.withSession!=='function'||
 typeof publicDB.withSession!=='function')return null;
 // Use the already-verified distinct local journal implementation unchanged.
 const journal=createLocalPublicOfferJournalStore({APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',DB:publicDB});
 return journal?{privateDB,journal}:null;
}
function publicationCommand(row,offerId){
 if(!row||row.offer_id!==offerId||!positive(row.version)||!uuid(row.operation_id))return null;
 const base={action:row.action,expectedVersion:row.version-1,operationId:row.operation_id};
 if(row.action==='withdraw')return termKeys.every(k=>row[k]===null)?base:null;
 const safe=safeSnapshot(row,offerId);
 if(!safe)return null;
 const {contract,state,offerId:id,version,...terms}=safe.snapshot;
 return {...base,terms};
}
function observed(result,cmd,version){
 if(result?.status!=='recorded'||result.receipt?.version!==version||
 result.receipt?.state!==(cmd.action==='publish'?'published':'withdrawn')||
 result.receipt?.replayed!==true||typeof result.current!=='boolean')return null;
 // Receipt is ONLY historical durable public-journal materialization; no live,
 // currently available offer or delivered customer-visible state is claimed.
 return Object.freeze({ok:true,state:'materialization-recorded',
  receipt:Object.freeze({version,action:cmd.action})});
}
/** Compose only in the isolated fixture. Explicit single version, fixed offer;
 * never synthesizes terms or grants from a request. No automatic retry loop.
 */
export function createLocalAtomicOfferMaterializer(env,configuredOfferId){
 const binding=bound(env,configuredOfferId);
 if(!binding)return null;
 return Object.freeze({
  async materialize(version){
   if(!gate(env)||!positive(version))return unavailable();
   try{
    const row=await binding.privateDB.withSession('first-primary').prepare(
     'SELECT operation_id,'+cols+' FROM local_pricing_atomic_decisions WHERE offer_id=? AND version=?'
    ).bind(configuredOfferId,version).first();
    if(!row||row.version!==version)return unavailable();
    const cmd=publicationCommand(row,configuredOfferId);
    if(!cmd)return unavailable();
    const prior=await binding.journal.reconcile(configuredOfferId,cmd);
    const known=observed(prior,cmd,version);
    if(known)return known;
    // Only an exact compatible 'not-recorded' observation permits ONE attempt.
    // The durable private decision row is immutable, NOT a fresh draft/proof.
    if(prior?.status!=='not-recorded')return unavailable();
    try{await binding.journal.apply(configuredOfferId,cmd)}catch{/* unknown ACK */}
    const after=await binding.journal.reconcile(configuredOfferId,cmd);
    const receipt=observed(after,cmd,version);
    return receipt??unavailable(); // next explicit call reconciles first
   }catch{return unavailable();}
  }
 });
}
/** The narrow authority reader is fixture server composition only. It returns
 * exactly #628's compact pair or null; never exposes actor, operation, DB binding,
 * draft or private revision. Customer-facing code only receives this capability.
 */
export function createLocalAtomicOfferPairReader(env,configuredOfferId){
 const binding=bound(env,configuredOfferId);
 if(!binding)return null;
 return async ()=>{
  if(!gate(env))return null;
  try{
   // Order matters: materialized journal read then fresh authority observation.
   // Both use first-primary with no fallback. A newer decision blocks old terms.
   const publicValue=await binding.journal.readCurrent(configuredOfferId);
   if(publicValue?.state!=='available')return null;
   const authorityRow=await binding.privateDB.withSession('first-primary').prepare(
    'SELECT '+cols+' FROM local_pricing_atomic_decisions WHERE offer_id=? ORDER BY version DESC LIMIT 1'
   ).bind(configuredOfferId).first();
   const safe=safeSnapshot(authorityRow,configuredOfferId);
   if(!safe)return null; // absent, withdrawn, malformed or unavailable
   // Equality includes every normalized public term, not only version. A valid
   // but incorrect journal row at the same version must also fail closed.
   if(JSON.stringify(publicValue)!==JSON.stringify(safe.value))return null;
   const {state,offerId,version,...terms}=publicValue;
   const snapshot={contract:'public-invitation-offer/v1',state:'published',offerId,version,...terms};
   return {snapshotJSON:JSON.stringify(snapshot),currentPointerJSON:JSON.stringify(safe.pointer)};
  }catch{return null;}
 };
}
