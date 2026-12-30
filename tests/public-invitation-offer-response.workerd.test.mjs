import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {publicInvitationOfferField as field} from '../workers/application/public-invitation-offer-response.mjs';

const pack=value=>JSON.stringify(value);
const unavailable={publicInvitationOffer:{state:'unavailable'}};
const pointer={state:'published',offerId:'fixture-invitation',version:3};
const snapshot={contract:'public-invitation-offer/v1',...pointer,currency:'INR',sellingAmountPaisa:17239,
 referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true};
const {contract,state,...safe}=snapshot;
const available={publicInvitationOffer:{state:'available',...safe}};
const cases=[
 ['available',pack(snapshot),pack(pointer),available],
 ['no reference',pack({...snapshot,referenceAmountPaisa:null}),pack(pointer),{publicInvitationOffer:{...available.publicInvitationOffer,referenceAmountPaisa:null}}],
 ['no pair',undefined,undefined,unavailable],
 ['withdrawn',pack(snapshot),pack({...pointer,state:'withdrawn'}),unavailable],
 ['stale',pack(snapshot),pack({...pointer,version:4}),unavailable],
 ['cross offer',pack(snapshot),pack({...pointer,offerId:'different-fixture'}),unavailable],
 ['private extra',pack({...snapshot,privateRevision:1}),pack(pointer),unavailable],
 ['checkout extra',pack({...snapshot,checkoutEnabled:true}),pack(pointer),unavailable],
 ['null tax',pack({...snapshot,advertisedTotalTaxInclusive:null}),pack(pointer),unavailable],
 ['payment-start',pack({...snapshot,hostingStartBasis:'payment-confirmation'}),pack(pointer),unavailable],
 ['TEST days',pack({...snapshot,hostingCalendarMonths:365}),pack(pointer),unavailable],
 ['equal reference',pack({...snapshot,referenceAmountPaisa:snapshot.sellingAmountPaisa}),pack(pointer),unavailable],
 ['duplicate key',pack(snapshot).replace('"version":3','"version":2,"version":3'),pack(pointer),unavailable],
 ['oversized input',' '.repeat(4097),pack(pointer),unavailable],
 ['invalid JSON','{',pack(pointer),unavailable],
];

test('read-only serialized DTO adapter: exact contract, fail-closed unavailable, no authorization input or private spill',()=>{
 for(const [label,s,p,expected] of cases){const actual=field(s,p);assert.deepEqual(actual,expected,label);assert.ok(Object.isFrozen(actual),label);assert.ok(Object.isFrozen(actual.publicInvitationOffer),label)}
 let touched=false;const hostile=new Proxy({}, {get(){touched=true;throw Error('must not access object')}});
 assert.deepEqual(field(hostile,pack(pointer)),unavailable);assert.equal(touched,false);
});

test('native local Worker proves reviewed projection survives runtime JSON boundary; no real route, authority or checkout',async t=>{
 const fixture=`import {publicInvitationOfferField as field} from './workers/application/public-invitation-offer-response.mjs';
 export default {fetch(request,env){
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405});
  // Internal fictional serialized data only. No request data selects an offer.
  const payload=field(env.FIXTURE_SNAPSHOT_JSON,env.FIXTURE_POINTER_JSON);
  return new Response(request.method==='HEAD'?null:JSON.stringify(payload),{headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }};`;
 const modules=[{type:'ESModule',path:'fixture.mjs',contents:fixture},...['workers/application/public-invitation-offer-response.mjs','tools/rehearsal/public-invitation-offer-projection.mjs'].map(path=>({type:'ESModule',path,contents:fs.readFileSync(path,'utf8')}))];
 // Different bindings, not caller parameters; no live network, D1, credentials,
 // pricing changes, or provider. Runtime is the project's nodejs_compat Worker.
 for(const [label,s,p,expected] of cases){
  const bindings={...(s===undefined?{}:{FIXTURE_SNAPSHOT_JSON:s}),...(p===undefined?{}:{FIXTURE_POINTER_JSON:p})};
  const mf=new Miniflare(convertV4MiniflareOptions({modules,compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],bindings}));
  try{
   const response=await mf.dispatchFetch('https://fixture.invalid/offer?checkoutEnabled=true&amount=1');
   assert.equal(response.status,200,label);assert.equal(response.headers.get('cache-control'),'no-store',label);
   assert.deepEqual(await response.json(),expected,label);
   const head=await mf.dispatchFetch('https://fixture.invalid/offer',{method:'HEAD'});assert.equal(head.status,200,label);assert.equal(await head.text(),'',label);
   const denied=await mf.dispatchFetch('https://fixture.invalid/offer',{method:'POST',body:'{}'});assert.equal(denied.status,405,label);
  }finally{await mf.dispose()}
 }
 t.diagnostic('15 isolated cases on native local Workerd, exact projector imported unchanged, no application route or source authority.');
});
