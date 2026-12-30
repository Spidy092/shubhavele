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
