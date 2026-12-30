import test from 'node:test';
import assert from 'node:assert/strict';
import {presentCustomerPublicOffer} from '../public/app/customer-public-offer.js';
import {formatPublicOfferAmountPaisa} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';

// Fictional amounts; no current offer, checkout or publication is inferred.
const offer={state:'available',offerId:'fictional-offer',version:7,currency:'INR',sellingAmountPaisa:123456,referenceAmountPaisa:246800,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true};
const present=value=>presentCustomerPublicOffer(value,formatPublicOfferAmountPaisa);
test('exact projected Customer offer shows only formatted display values',()=>{
 assert.deepEqual(present(offer),{state:'available',selling:'₹1,234.56',reference:'₹2,468.00',term:'12 calendar months from first successful publication',tax:'Tax included.'});
 assert.deepEqual(present({...offer,referenceAmountPaisa:null}),{...present(offer),reference:null});
 assert.deepEqual(present({...offer,sellingAmountPaisa:1,referenceAmountPaisa:null}),{...present(offer),selling:'₹0.01',reference:null});
 assert.equal(Object.hasOwn(present(offer),'offerId'),false);
 assert.equal(Object.hasOwn(present(offer),'checkoutEnabled'),false);
});
test('unavailable, absent or malformed offer clears all numeric presentation',()=>{
 const bad=[undefined,null,{state:'unavailable'}, {}, {...offer,state:'unavailable'}, {...offer,referenceAmountPaisa:123456}, {...offer,referenceAmountPaisa:123455}, {...offer,hostingStartBasis:'payment-confirmation'}, {...offer,hostingCalendarMonths:6}, {...offer,offerId:'fictional-offer\n'}, {...offer,privateNote:'never display'}, {...offer,sellingAmountPaisa:0}, {...offer,version:0}, {...offer,version:1.5}, {...offer,currency:'USD'}, {...offer,advertisedTotalTaxInclusive:false}, {...offer,sellingAmountPaisa:Number.MAX_SAFE_INTEGER+1}];
 for(const dto of bad)assert.deepEqual(present(dto),{state:'unavailable'});
 assert.deepEqual(presentCustomerPublicOffer(offer),{state:'unavailable'});
});
