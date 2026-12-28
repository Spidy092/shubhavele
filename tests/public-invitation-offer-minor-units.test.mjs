import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPublicInvitationOffer as project} from '../tools/rehearsal/public-invitation-offer-projection.mjs';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';

// Unrelated fictional values only; not an offer or actual product amount.
const pointer=Object.freeze({state:'published',offerId:'fixture-invitation',version:7});
const snapshot=Object.freeze({contract:'public-invitation-offer/v1',state:'published',offerId:pointer.offerId,version:pointer.version,
 currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:null,hostingCalendarMonths:12,
 hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
test('exact INR display preserves every minor unit including adjacent accepted upper-bound values',()=>{
 assert.equal(format(199901),'₹1,999.01');
 assert.equal(format(1),'₹0.01');
 assert.equal(format(100),'₹1.00');
 assert.equal(format(123456789),'₹12,34,567.89');
 const lower=Number.MAX_SAFE_INTEGER-1,upper=Number.MAX_SAFE_INTEGER;
 assert.equal(format(lower),'₹9,00,71,99,25,47,409.90');
 assert.equal(format(upper),'₹9,00,71,99,25,47,409.91');
 for(const amount of [lower,upper]){
  const result=project({...snapshot,sellingAmountPaisa:amount},pointer);
  assert.equal(result.state,'available');assert.equal(result.sellingAmountPaisa,amount);
  assert.equal(format(result.sellingAmountPaisa),format(amount));
 }
 assert.notEqual(format(lower),format(upper));
});
test('invalid or absent amounts are not shown as an advertised price',()=>{
 for(const amount of [0,-1,1.5,'199901',NaN,Infinity,null,undefined,Number.MAX_SAFE_INTEGER+1,1n,{},[]]){
  assert.equal(format(amount),null);
 }
});
