// NONSHIPPING disposable local Customer review composition. Never a
// deployment entry. The native catalogue owns response composition and no
// quote/payment/checkout flags or routes are changed.
import {createApp} from '../../workers/application/index.mjs';
import {createLocalAtomicOfferPairReader} from './operator-pricing-atomic-delivery.mjs';

export function createLocalCustomerOfferReviewApp(configuredOfferId){
 const readAtomicPair=async env=>{
  // Defence in depth for the three explicitly distinct local bindings.
  // Wrapper identity is not proof of remote resource identity.
  if(!env?.DB||env.DB===env.ATOMIC_PRICING_AUTHORITY||env.DB===env.PUBLIC_OFFER_JOURNAL)return null;
  const read=createLocalAtomicOfferPairReader(env,configuredOfferId);
  return typeof read==='function'?read():null;
 };
 return Object.freeze(createApp({
  readPublicInvitationOffer:readAtomicPair,readCustomerOfferReview:configuredOfferId==='standard-invitation'?readAtomicPair:undefined
 }));
}

