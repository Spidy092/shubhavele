// Read-only disclosure candidate for exact persisted legacy hosting terms.
// No catalogue/current config read, new price, activation, tax, payment,
// order mutation or inferred hosting date. Caller supplies an owned order row.
import { hostingOffer } from './hosting-offer.mjs';
import { HOSTING_SOLD_TERM_CONTRACT, resolveHostingSoldTerm } from './hosting-calendar-term.mjs';

const unavailable=()=>Object.freeze({available:false});
const fields=['id','invitation_id','revision_id','amount_paisa','currency','hosting_offer','hosting_days','paid_at'];
const knownOwnData=row=>row&&typeof row==='object'&&!Array.isArray(row)&&fields.every(key=>{
 const d=Object.getOwnPropertyDescriptor(row,key);return d&&Object.hasOwn(d,'value');
});
export function discloseStoredHostingTerm(row){
 if(!knownOwnData(row))return unavailable();
 const {id,invitation_id,revision_id,amount_paisa,currency,hosting_offer,hosting_days,paid_at}=row;
 // Same explicitly configured sandbox amount bounds as the existing
 // historical writer. Do not coerce a string, missing term or unknown currency.
 if(currency!=='INR'||!Number.isSafeInteger(amount_paisa)||amount_paisa<100||amount_paisa>100000000||
    typeof hosting_offer!=='string'||!Number.isSafeInteger(hosting_days)||hosting_days<1||hosting_days>36500)return unavailable();
 const parts=hosting_offer.split('.');
 if(parts.length!==4)return unavailable();
 try{
  // The old builder has no standalone parser. Reuse its exact canonical
  // formatting/validation with an inert technical context derived ONLY from
  // the persisted key/row. This does not configure an application or allow
  // checkout. Never consult current APP_ORIGIN, price or selected offer.
  const canonical=hostingOffer({
   APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost',
   TEST_HOSTING_OFFER:JSON.stringify({version:parts[0],days:hosting_days})
  },{currency,amountPaisa:amount_paisa});
  if(canonical?.key!==hosting_offer||canonical.days!==hosting_days)return unavailable();
  // The prior sold-day writer starts the term at confirmed payment. Use
  // the shared sold-term validation, but never supply payment-order expires_at:
  // that field is checkout TTL, not an authoritative hosting-end observation.
  const resolved=resolveHostingSoldTerm({
   soldTerm:{contract:HOSTING_SOLD_TERM_CONTRACT,kind:'legacy-days',invitationId:invitation_id,orderId:id,
    offerRevision:hosting_offer,paidRevisionId:revision_id,purchasedAtMs:paid_at,days:hosting_days,expiresAtMs:null},
   existingActivation:null,firstSuccessReceipt:null
  });
  if(resolved.status!=='legacy-retained'||resolved.soldTerm.days!==hosting_days)return unavailable();
  return Object.freeze({available:true,kind:'fixed_days',durationDays:resolved.soldTerm.days,startBasis:'payment_confirmation'});
 }catch{return unavailable();}
}
