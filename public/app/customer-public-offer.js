// Presentation only: accepts the already-projected plain JSON response.
// The caller supplies the canonical INR minor-unit formatter. This never
// establishes publisher, price, checkout or entitlement authority.
const unavailable=()=>({state:'unavailable'});
const keys=['state','offerId','version','currency','sellingAmountPaisa','referenceAmountPaisa','hostingCalendarMonths','hostingStartBasis','advertisedTotalTaxInclusive'];
const positive=n=>Number.isSafeInteger(n)&&n>0;
const exact=(v,fields)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));

export function presentCustomerPublicOffer(value,formatPublicOfferAmountPaisa){
 if(typeof formatPublicOfferAmountPaisa!=='function'||!exact(value,keys)||value.state!=='available'||typeof value.offerId!=='string'||/^[a-z0-9][a-z0-9-]{0,46}$/.exec(value.offerId)?.[0]!==value.offerId||
  !positive(value.version)||value.currency!=='INR'||!positive(value.sellingAmountPaisa)||
  !(value.referenceAmountPaisa===null||positive(value.referenceAmountPaisa)&&value.referenceAmountPaisa>value.sellingAmountPaisa)||
  value.hostingCalendarMonths!==12||value.hostingStartBasis!=='first-successful-publication'||value.advertisedTotalTaxInclusive!==true)return unavailable();
 const selling=formatPublicOfferAmountPaisa(value.sellingAmountPaisa),reference=value.referenceAmountPaisa===null?null:formatPublicOfferAmountPaisa(value.referenceAmountPaisa);
 if(selling===null||value.referenceAmountPaisa!==null&&reference===null)return unavailable();
 return {state:'available',selling,reference,term:value.hostingCalendarMonths+' calendar months from first successful publication',tax:'Tax included.'};
}

// Disposable review readback comparison only. Preserve the ordinary formatted
// model's existing shape; callers retain a separate exact public-safe copy.
// Neither equality nor explicit user review conveys eligibility or a quote lock.
const reviewReceipts=new WeakSet();
const reviewMarkerKeys=['contract','available','offerId','version'];
export function customerPublicOfferReviewReceipt(value,marker,formatter){
 if(presentCustomerPublicOffer(value,formatter).state!=='available'||!exact(marker,reviewMarkerKeys)||
   marker.contract!=='local-customer-offer-review/v1'||marker.available!==true||
   marker.offerId!==value.offerId||marker.version!==value.version||value.offerId!=='standard-invitation')return null;
 const receipt=Object.freeze(Object.fromEntries(keys.map(key=>[key,value[key]])));
 reviewReceipts.add(receipt);return receipt;
}
export function sameCustomerPublicOfferReceipt(a,b){
 return reviewReceipts.has(a)&&reviewReceipts.has(b)&&keys.every(key=>a[key]===b[key]);
}
