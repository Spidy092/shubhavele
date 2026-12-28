import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPublicInvitationOffer as project} from '../tools/rehearsal/public-invitation-offer-projection.mjs';

// Unrelated fictional values only; not an offer or actual product amount.
const pointer=Object.freeze({state:'published',offerId:'fixture-invitation',version:7});
const snapshot=Object.freeze({contract:'public-invitation-offer/v1',state:'published',offerId:pointer.offerId,version:pointer.version,
 currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:null,hostingCalendarMonths:12,
 hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
const unavailable={state:'unavailable'};
function shape(s=snapshot){return {state:'available',offerId:s.offerId,version:s.version,currency:s.currency,
 sellingAmountPaisa:s.sellingAmountPaisa,referenceAmountPaisa:s.referenceAmountPaisa,
 hostingCalendarMonths:s.hostingCalendarMonths,hostingStartBasis:s.hostingStartBasis,
 advertisedTotalTaxInclusive:s.advertisedTotalTaxInclusive};}
const reject=(s,p=pointer)=>assert.deepEqual(project(s,p),unavailable);
test('explicit current published pair projects only exact public-safe scalar data; nullable reference remains null',()=>{
 const result=project(snapshot,pointer);
 assert.deepEqual(result,shape());assert.ok(Object.isFrozen(result));assert.notEqual(result,snapshot);
 assert.notEqual(project(snapshot,pointer),result);assert.equal(snapshot.referenceAmountPaisa,null);
 assert.equal(Object.hasOwn(result,'checkoutEnabled'),false);
 const withReference={...snapshot,referenceAmountPaisa:28613};
 assert.deepEqual(project(withReference,pointer),shape(withReference));
 assert.equal(withReference.referenceAmountPaisa,28613);
 const limit={...snapshot,sellingAmountPaisa:Number.MAX_SAFE_INTEGER};
 assert.deepEqual(project(limit,pointer),shape(limit));
});
test('absent, stale, mismatched, withdrawn, unknown publication or private draft cannot project',()=>{
 for(const s of [null,undefined,{...snapshot,state:'withdrawn'},{...snapshot,state:'private-draft'},
  {...snapshot,state:'unknown'},{...snapshot,contract:'public-invitation-offer/v2'},
  {...snapshot,offerId:'another-offer'},{...snapshot,version:6},{...snapshot,version:8}])reject(s);
 for(const p of [null,undefined,{...pointer,state:'withdrawn'},{...pointer,state:'unavailable'},
  {...pointer,offerId:'another-offer'},{...pointer,version:6},{...pointer,version:8}])reject(snapshot,p===undefined?null:p);
 assert.deepEqual(project(snapshot),unavailable);assert.ok(Object.isFrozen(project(snapshot,null)));
});
test('selling minor units are positive safe integers; present reference strictly exceeds selling',()=>{
 for(const v of [0,-1,1.5,'17239',NaN,Infinity,null,undefined,Number.MAX_SAFE_INTEGER+1,1n])
  reject({...snapshot,sellingAmountPaisa:v});
 for(const v of [0,-1,1.5,'28613',NaN,Infinity,undefined,Number.MAX_SAFE_INTEGER+1,1n,17239,17238])
  reject({...snapshot,referenceAmountPaisa:v});
 const missing={...snapshot};delete missing.referenceAmountPaisa;reject(missing);
 // Equal/absent private reference must be normalized by a future approved
 // publisher, never silently invented or changed here.
});
test('only explicit INR, twelve calendar months from first successful publication, and advertised tax-inclusive total',()=>{
 for(const patch of [{currency:'USD'},{currency:'inr'},{hostingCalendarMonths:365},{hostingCalendarMonths:11},
  {hostingCalendarMonths:'12'},{hostingStartBasis:'purchase-date'},{hostingStartBasis:'first-preview'},
  {advertisedTotalTaxInclusive:false},{advertisedTotalTaxInclusive:'true'},{advertisedTotalTaxInclusive:null}])reject({...snapshot,...patch});
 for(const k of ['currency','hostingCalendarMonths','hostingStartBasis','advertisedTotalTaxInclusive']){
  const s={...snapshot};delete s[k];reject(s);
 }
});
test('extra private or tax calculation fields, malformed identifiers and versions fail closed',()=>{
 for(const patch of [{actorId:'fixture-actor'},{privateRevision:7},{merchant:'fixture'},{provider:'fixture'},
  {taxRateBasisPoints:100},{taxAmountPaisa:1},{taxTreatment:'inclusive'},
  {savings:1},{discountEndsAt:1},{checkoutEnabled:false},{[Symbol('private')]:1}])reject({...snapshot,...patch});
 reject(snapshot,{...pointer,privateRevision:7});
 for(const v of ['', 'A','a\n','a\u2028','a\u2029','../offer','é','x'.repeat(48),null])reject({...snapshot,offerId:v},{...pointer,offerId:v});
 for(const v of [0,-1,1.5,'7',Number.MAX_SAFE_INTEGER+1,null])reject({...snapshot,version:v},{...pointer,version:v});
});
test('non-plain, non-enumerable and accessor data rejected without invoking getters',()=>{
 let called=0;
 const a={...snapshot};Object.defineProperty(a,'sellingAmountPaisa',{enumerable:true,get(){called++;return 17239;}});
 reject(a);
 const p={...pointer};Object.defineProperty(p,'version',{enumerable:true,get(){called++;return 7;}});
 reject(snapshot,p);
 assert.equal(called,0);
 const hidden={...snapshot};Object.defineProperty(hidden,'version',{enumerable:false});
 reject(hidden);
 reject(Object.assign(Object.create({private:true}),snapshot));
 reject(snapshot,Object.assign(Object.create({private:true}),pointer));
 reject([],pointer);reject(snapshot,[]);
 const nullProto=Object.assign(Object.create(null),snapshot),nullPointer=Object.assign(Object.create(null),pointer);
 assert.deepEqual(project(nullProto,nullPointer),shape());
});
test('proxy and revoked proxy rejected before any property/prototype trap',()=>{
 let called=0;
 const trap=()=>{called++;throw Error('unexpected trap');};
 const handler={get:trap,getPrototypeOf:trap,ownKeys:trap,getOwnPropertyDescriptor:trap};
 reject(new Proxy(snapshot,handler));reject(snapshot,new Proxy(pointer,handler));
 const revocable=Proxy.revocable(snapshot,handler);revocable.revoke();reject(revocable.proxy);
 assert.equal(called,0);
});
