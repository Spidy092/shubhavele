// Isolated Node rehearsal only. Does not publish, read drafts, verify authority,
// change checkout, or interpret an advertised tax-inclusive total as a tax calculation.
import { types } from 'node:util';

const contract='public-invitation-offer/v1';
const pointerKeys=['state','offerId','version'];
const snapshotKeys=['contract','state','offerId','version','currency','sellingAmountPaisa',
 'referenceAmountPaisa','hostingCalendarMonths','hostingStartBasis','advertisedTotalTaxInclusive'];
const unavailable=Object.freeze({state:'unavailable'});
const positive=v=>Number.isSafeInteger(v)&&v>0;
const offerId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,46}$/.exec(v)?.[0]===v;

// Only exact own enumerable data properties, with no untrusted evaluation.
// Node's proxy detection precedes all reflection; a proxy is not plain data.
function readExact(input,keys){
 if(!input||typeof input!=='object'||types.isProxy(input)||Array.isArray(input))return null;
 const proto=Object.getPrototypeOf(input);
 if(proto!==Object.prototype&&proto!==null)return null;
 const own=Reflect.ownKeys(input);
 if(own.length!==keys.length||!keys.every(k=>own.includes(k)))return null;
 const result=Object.create(null);
 for(const key of keys){
  const desc=Object.getOwnPropertyDescriptor(input,key);
  if(!desc||!Object.hasOwn(desc,'value')||desc.enumerable!==true)return null;
  result[key]=desc.value;
 }
 return result;
}

/**
 * Pure projection of an explicitly supplied public snapshot against a separately
 * supplied current published pointer. Caller must establish actual publisher
 * authority, current identity and cache/withdrawal semantics outside this helper.
 * "available" means only this supplied pair validates; never checkout availability.
 */
export function projectPublicInvitationOffer(snapshot,currentPublicOffer){
 try{
  const p=readExact(currentPublicOffer,pointerKeys),s=readExact(snapshot,snapshotKeys);
  if(!p||!s||p.state!=='published'||s.state!=='published'||s.contract!==contract||
   !offerId(p.offerId)||!positive(p.version)||s.offerId!==p.offerId||s.version!==p.version||
   s.currency!=='INR'||!positive(s.sellingAmountPaisa)||
   !(s.referenceAmountPaisa===null||(positive(s.referenceAmountPaisa)&&s.referenceAmountPaisa>s.sellingAmountPaisa))||
   s.hostingCalendarMonths!==12||s.hostingStartBasis!=='first-successful-publication'||
   s.advertisedTotalTaxInclusive!==true)return unavailable;
  return Object.freeze({state:'available',offerId:s.offerId,version:s.version,currency:s.currency,
   sellingAmountPaisa:s.sellingAmountPaisa,referenceAmountPaisa:s.referenceAmountPaisa,
   hostingCalendarMonths:s.hostingCalendarMonths,hostingStartBasis:s.hostingStartBasis,
   advertisedTotalTaxInclusive:s.advertisedTotalTaxInclusive});
 }catch{return unavailable;}
}
