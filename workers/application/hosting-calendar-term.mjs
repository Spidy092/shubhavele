// Pure local sold-term candidate. No actual order, publisher, clock receipt,
// entitlement, legacy migration, renewal, access grant or payment operation.
export const HOSTING_SOLD_TERM_CONTRACT='hosting-sold-term/v1';
export const FIRST_HOSTING_SUCCESS_CONTRACT='first-hosting-success/v1';

const common=['contract','kind','invitationId','orderId','offerRevision','paidRevisionId','purchasedAtMs'];
const MONTH_KEYS=[...common,'months','calendar'];
const LEGACY_KEYS=[...common,'days','expiresAtMs'];
const SUCCESS_KEYS=['contract','invitationId','orderId','offerRevision','paidRevisionId','publishedRevisionId',
 'receiptRef','publicationGeneration','kind','firstSuccessfulPublication','firstSucceededAtMs','artifactSha256'];
const scopeKeys=['invitationId','orderId','offerRevision','paidRevisionId'];
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
 [Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&
 keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const positive=v=>Number.isSafeInteger(v)&&v>0;
const stamp=v=>positive(v)&&v<=8640000000000000;
const opaque=v=>typeof v==='string'&&v.length>=1&&v.length<=128&&!/[^A-Za-z0-9_.:-]/.test(v);
const digest=v=>typeof v==='string'&&v.length===64&&!/[^a-f0-9]/.test(v);
const copy=(v,keys)=>Object.freeze(Object.fromEntries(keys.map(k=>[k,v[k]])));
const same=(a,b,keys)=>keys.every(k=>a[k]===b[k]);
const unavailable=()=>Object.freeze({status:'unavailable'});

// Explicit UTC technical fixture compatibility; never infer this calendar for new Indian terms.
// Preserve UTC time-of-day; clamp source day to final target month, once.
export function addHostingCalendarMonthsUtc(firstSucceededAtMs,months){
 if(!stamp(firstSucceededAtMs)||!positive(months))throw new RangeError('Invalid calendar hosting term');
 const date=new Date(firstSucceededAtMs),d=date.getUTCDate(),year=date.getUTCFullYear(),month=date.getUTCMonth();
 const target=month+months;
 if(!Number.isSafeInteger(target)||!Number.isSafeInteger(target+1))throw new RangeError('Invalid calendar hosting term');
 const last=new Date(firstSucceededAtMs);
 // Date.UTC() remaps 0..99; setUTCFullYear is explicit and keeps time.
 last.setUTCFullYear(year,target+1,0);
 const maxDay=last.getUTCDate();
 date.setUTCDate(1);
 date.setUTCFullYear(year,target,Math.min(d,maxDay));
 const expiry=date.getTime();
 if(!stamp(expiry)||expiry<=firstSucceededAtMs)throw new RangeError('Invalid calendar hosting term');
 return expiry;
}

// Owner-selected India civil calendar. All accepted epochs are after 1970;
// IANA Asia/Kolkata has UTC+05:30 and no DST since October 1945.
// https://data.iana.org/time-zones/tzdb/asia
// Shift the instant into India wall-clock fields, reuse the same once-only
// target-month clamp, then shift back to the UTC epoch stored in receipts.
const IST_OFFSET_MS=330*60*1000;
export function addHostingCalendarMonthsIst(firstSucceededAtMs,months){
 if(!stamp(firstSucceededAtMs)||!positive(months))throw new RangeError('Invalid calendar hosting term');
 const civil=firstSucceededAtMs+IST_OFFSET_MS;
 const expiry=addHostingCalendarMonthsUtc(civil,months)-IST_OFFSET_MS;
 if(!stamp(expiry)||expiry<=firstSucceededAtMs)throw new RangeError('Invalid calendar hosting term');
 return expiry;
}

function calendarSold(v){
 return exact(v,MONTH_KEYS)&&v.contract===HOSTING_SOLD_TERM_CONTRACT&&v.kind==='calendar-months'&&
 scopeKeys.every(k=>opaque(v[k]))&&stamp(v.purchasedAtMs)&&positive(v.months)&&['UTC','Asia/Kolkata'].includes(v.calendar);
}
function legacySold(v){
 return exact(v,LEGACY_KEYS)&&v.contract===HOSTING_SOLD_TERM_CONTRACT&&v.kind==='legacy-days'&&
 ['invitationId','orderId','paidRevisionId'].every(k=>opaque(v[k]))&&
 (v.offerRevision===null||opaque(v.offerRevision))&&(v.purchasedAtMs===null||stamp(v.purchasedAtMs))&&
 (v.days===null||positive(v.days))&&(v.expiresAtMs===null||stamp(v.expiresAtMs));
}
function firstSuccess(v,sold){
 // Exact scope asserted by a future authoritative publisher, not by a client
 // flag, purchase time, job row, latest observation, or shape alone.
 return exact(v,SUCCESS_KEYS)&&v.contract===FIRST_HOSTING_SUCCESS_CONTRACT&&
 same(v,sold,scopeKeys)&&opaque(v.publishedRevisionId)&&opaque(v.receiptRef)&&
 positive(v.publicationGeneration)&&v.kind==='live'&&v.firstSuccessfulPublication===true&&
 stamp(v.firstSucceededAtMs)&&v.firstSucceededAtMs>=sold.purchasedAtMs&&digest(v.artifactSha256);
}
function newActivation(sold,success){
 return Object.freeze({soldTerm:copy(sold,MONTH_KEYS),firstSuccess:copy(success,SUCCESS_KEYS),
  expiresAtMs:(sold.calendar==='Asia/Kolkata'?addHostingCalendarMonthsIst:addHostingCalendarMonthsUtc)(success.firstSucceededAtMs,sold.months)});
}

// Future consumer must load the original immutable sold record and a
// durable exact first-success receipt from authorized publication, not infer
// them from current offer/prices, payment/capture/frozen/observed time. This is
// an immutable candidate projection, NOT a persistence/atomicity guarantee.
export function resolveHostingSoldTerm(input){
 if(!exact(input,['soldTerm','existingActivation','firstSuccessReceipt']))return unavailable();
 const {soldTerm:sold,existingActivation:recorded,firstSuccessReceipt:success}=input;
 if(legacySold(sold)){
  // Even if a newer catalog/first-success event exists, do not translate a
  // legacy sold-day term into calendar months or synthesize a missing expiry.
  if(recorded!==undefined&&recorded!==null)return unavailable();
  return Object.freeze({status:'legacy-retained',soldTerm:copy(sold,LEGACY_KEYS)});
 }
 if(!calendarSold(sold))return unavailable();
 try{
  if(recorded!==undefined&&recorded!==null){
   if(!exact(recorded,['soldTerm','firstSuccess','expiresAtMs'])||!calendarSold(recorded.soldTerm)||
      !same(recorded.soldTerm,sold,MONTH_KEYS)||!firstSuccess(recorded.firstSuccess,sold))return unavailable();
   const original=newActivation(sold,recorded.firstSuccess);
   if(recorded.expiresAtMs!==original.expiresAtMs)return unavailable();
   if(success!==undefined&&success!==null&&(!firstSuccess(success,sold)||!same(success,recorded.firstSuccess,SUCCESS_KEYS)))
    return unavailable(); // conflicting alleged first receipt: no rewrite
   return Object.freeze({status:'recorded',activation:original});
  }
  if(success===undefined||success===null)return Object.freeze({status:'awaiting-first-publication',soldTerm:copy(sold,MONTH_KEYS)});
  if(!firstSuccess(success,sold))return unavailable();
  return Object.freeze({status:'activation-candidate',activation:newActivation(sold,success)});
 }catch{return unavailable();}
}
