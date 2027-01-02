import test from 'node:test';
import assert from 'node:assert/strict';
import {customerPublicOfferReviewReceipt as receipt,sameCustomerPublicOfferReceipt as same,presentCustomerPublicOffer} from '../public/app/customer-public-offer.js';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';
const base={state:'available',offerId:'standard-invitation',version:1,currency:'INR',sellingAmountPaisa:17239,
 referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true};
const marker=v=>({contract:'local-customer-offer-review/v1',available:true,offerId:v.offerId,version:v.version});
test('explicit local marker retains every validated public term without changing the ordinary presenter',()=>{
 const a=receipt(base,marker(base),format),b=receipt({...base},marker(base),format);
 assert.ok(a&&b);assert.deepEqual(a,base);assert.ok(Object.isFrozen(a));assert.equal(same(a,b),true);
 assert.deepEqual(presentCustomerPublicOffer(base,format),{state:'available',selling:'₹172.39',reference:'₹286.13',term:'12 calendar months from first successful publication',tax:'Tax included.'});
 for(const changed of [{...base,version:2},{...base,referenceAmountPaisa:null},{...base,sellingAmountPaisa:17240}]){
  const copy=receipt(changed,marker(changed),format);assert.ok(copy);assert.equal(same(a,copy),false);
 }
 assert.equal(same(a,{...a}),false);assert.equal(same(null,a),false);
});
test('absent, stale, invalid marker or invalid offer never becomes a review receipt',()=>{
 const good=marker(base);
 for(const bad of [null,{},[],{...good,available:false},{...good,version:2},{...good,offerId:'other'},{...good,extra:true},{...good,contract:'v2'}])
  assert.equal(receipt(base,bad,format),null);
 for(const bad of [null,{state:'unavailable'},{...base,extra:true},{...base,version:0},{...base,hostingCalendarMonths:11},
  {...base,offerId:'premium-invitation'},{...base,advertisedTotalTaxInclusive:false},{...base,currency:'USD'}])
  assert.equal(receipt(bad,bad?.state==='available'?marker(bad):good,format),null);
});
