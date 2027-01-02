// NONSHIPPING disposable fixture only. A quote candidate is not an order,
// eligibility, payment authority, tax calculation, entitlement or publication.
// No client amount, payer, actual template mapping or legacy-day conversion.
import {types} from 'node:util';
import {createLocalAtomicOfferPairReader} from './operator-pricing-atomic-delivery.mjs';
import {publicInvitationOfferField} from '../../workers/application/public-invitation-offer-response.mjs';

const unavailable=Object.freeze({state:'unavailable'});
const invalidSelection=Object.freeze({state:'review-required',reason:'invalid-selection'});
const offerChanged=Object.freeze({state:'review-required',reason:'offer-changed'});
const offers=new Set(['standard-invitation','premium-invitation','signature-invitation']);
const fixtureId=v=>typeof v==='string'&&v.length<=128&&/^fixture-[A-Za-z0-9_.:-]+$/.exec(v)?.[0]===v;
const gate=env=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&
 env.TEST_OPERATOR_PRICING_ATOMIC_DECISION==='enabled'&&
 env.TEST_PUBLIC_OFFER_JOURNAL_D1==='enabled'&&
 env.TEST_OPERATOR_PRICING_ATOMIC_DELIVERY==='enabled'&&
 env.TEST_CUSTOMER_ATOMIC_QUOTE_CANDIDATE==='enabled'&&
 env.TEAM_TEST_ONLY!=='true';

function scopeOf(input){
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return null;
 const proto=Object.getPrototypeOf(input),keys=['invitationId','draftRevisionId','offerId'];
 if((proto!==Object.prototype&&proto!==null)||Reflect.ownKeys(input).length!==keys.length)return null;
 const scope=Object.create(null);
 for(const k of keys){
  const d=Object.getOwnPropertyDescriptor(input,k);
  if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;
  scope[k]=d.value;
 }
 if(!fixtureId(scope.invitationId)||!fixtureId(scope.draftRevisionId)||
 scope.invitationId===scope.draftRevisionId||!offers.has(scope.offerId))return null;
 return Object.freeze(scope);
}

/** Only constructed by a disposable server fixture. The offer ID and fixed
 * invitation/draft-revision scope are composed once; this is not a proof that
 * an actual customer's design is eligible. The sole comparison parameter is
 * the version previously selected in that fixture. A caller never supplies
 * an amount, a payer, an offer selection, a reader or a database binding.
 */
export function createLocalCustomerQuoteCandidateReader(env,input){
 if(!gate(env))return null;
 const scope=scopeOf(input);
 if(!scope)return null;
 const readPair=createLocalAtomicOfferPairReader(env,scope.offerId);
 if(typeof readPair!=='function')return null;
 return async expectedOfferVersion=>{
  if(!gate(env))return unavailable;
  if(!Number.isSafeInteger(expectedOfferVersion)||expectedOfferVersion<=0)return invalidSelection;
  try{
   const pair=await readPair();
   if(!gate(env))return unavailable;
   // Strict reviewed compact pair projector, never infer prices from stale
   // display, a private draft, the TEST provider quote, or missing settings.
   const {publicInvitationOffer:offer}=publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON);
   if(offer.state!=='available'||offer.offerId!==scope.offerId)return unavailable;
   if(offer.version!==expectedOfferVersion)return offerChanged;
   // The offer DTO already establishes each following scalar. Keep reference
   // price OUT of the quote (display only) and do not infer a tax split, any
   // customer/payer ID, sold hosting activation, validity deadline or days.
   const quote=Object.freeze({
    contract:'local-customer-quote-candidate/v1',
    invitationId:scope.invitationId,draftRevisionId:scope.draftRevisionId,
    offerId:offer.offerId,offerVersion:offer.version,currency:offer.currency,
    sellingAmountPaisa:offer.sellingAmountPaisa,
    hostingCalendarMonths:offer.hostingCalendarMonths,hostingStartBasis:offer.hostingStartBasis,
    advertisedTotalTaxInclusive:offer.advertisedTotalTaxInclusive
   });
   return Object.freeze({state:'quote-candidate',quote});
  }catch{return unavailable;}
 };
}
