import test from 'node:test';
import assert from 'node:assert/strict';
import {HOSTING_SOLD_TERM_CONTRACT as TERM,FIRST_HOSTING_SUCCESS_CONTRACT as FIRST,
 addHostingCalendarMonthsUtc as add,resolveHostingSoldTerm as resolve} from '../workers/application/hosting-calendar-term.mjs';
const at=s=>Date.parse(s);
const sold={contract:TERM,kind:'calendar-months',invitationId:'fictional-invitation',orderId:'fictional-order',
 offerRevision:'fictional-offer-v1',paidRevisionId:'fictional-paid-revision',purchasedAtMs:at('2026-12-01T00:00:00.000Z'),months:12,calendar:'UTC'};
const success={contract:FIRST,invitationId:sold.invitationId,orderId:sold.orderId,offerRevision:sold.offerRevision,
 paidRevisionId:sold.paidRevisionId,publishedRevisionId:'fictional-published-revision',receiptRef:'fictional-first-success',
 publicationGeneration:3,kind:'live',firstSuccessfulPublication:true,firstSucceededAtMs:at('2028-02-29T12:34:56.789Z'),artifactSha256:'a'.repeat(64)};
const input=extra=>({soldTerm:sold,existingActivation:undefined,firstSuccessReceipt:undefined,...extra});
const unavailable={status:'unavailable'};

test('explicit calendar months clamp target month-end once, preserve exact UTC time and year rollover',()=>{
 for(const [s,months,end] of [
  ['2027-01-31T10:20:30.456Z',1,'2027-02-28T10:20:30.456Z'],
  ['2028-01-31T00:00:00.001Z',1,'2028-02-29T00:00:00.001Z'],
  ['2028-02-29T12:34:56.789Z',12,'2029-02-28T12:34:56.789Z'],
  ['2027-01-31T23:59:59.999Z',2,'2027-03-31T23:59:59.999Z'],
  ['2027-12-31T14:00:00.123Z',2,'2028-02-29T14:00:00.123Z'],
  ['2027-11-30T07:08:09.010Z',3,'2028-02-29T07:08:09.010Z'],
  ['2028-01-15T05:06:07.008Z',13,'2029-02-15T05:06:07.008Z'],
  ['2027-12-01T00:00:00.000Z',12,'2028-12-01T00:00:00.000Z'],
 ])assert.equal(add(at(s),months),at(end),s+' + '+months);
 for(const [s,m] of [[NaN,12],[-1,12],[0,12],[1.5,12],[8640000000000001,1],[8640000000000000,1],
  [at('2027-01-01T00:00:00Z'),0],[at('2027-01-01T00:00:00Z'),1.5],[at('2027-01-01T00:00:00Z'),'12'],
  [at('2027-01-01T00:00:00Z'),Number.MAX_SAFE_INTEGER]])
   assert.throws(()=>add(s,m),RangeError);
});

test('await actual first-success input, not payment/purchase/job/observed/republish; explicit term count and exact sold scope',()=>{
 const pending=resolve(input());assert.equal(pending.status,'awaiting-first-publication');
 assert.deepEqual(pending.soldTerm,sold);assert.notEqual(pending.soldTerm,sold);
 const result=resolve(input({firstSuccessReceipt:success}));
 assert.equal(result.status,'activation-candidate');assert.equal(result.activation.expiresAtMs,at('2029-02-28T12:34:56.789Z'));
 assert.notEqual(result.activation.expiresAtMs,add(sold.purchasedAtMs,sold.months));
 assert.deepEqual(result.activation.firstSuccess,success);assert.deepEqual(result.activation.soldTerm,sold);
 assert.ok(Object.isFrozen(result.activation)&&Object.isFrozen(result.activation.soldTerm)&&Object.isFrozen(result.activation.firstSuccess));
 const differentlySold={...sold,months:2};
 assert.equal(resolve(input({soldTerm:differentlySold,firstSuccessReceipt:success})).activation.expiresAtMs,at('2028-04-29T12:34:56.789Z'));
 for(const receipt of [{...success,firstSucceededAtMs:sold.purchasedAtMs-1},{...success,kind:'tombstone'},
  {...success,firstSuccessfulPublication:false},{...success,publicationGeneration:0},{...success,offerRevision:'fictional-other-offer'},
  {...success,invitationId:'fictional-other-invitation'},{...success,orderId:'fictional-other-order'},
  {...success,paidRevisionId:'fictional-other-paid-revision'},{...success,artifactSha256:'unknown'},
  {...success,observedAt:success.firstSucceededAtMs},{...success,firstSucceededAtMs:undefined},{}])
   assert.deepEqual(resolve(input({firstSuccessReceipt:receipt})),unavailable);
 for(const term of [{...sold,months:undefined},{...sold,months:0},{...sold,months:365.5},{...sold,calendar:'unknown'},
  {...sold,contract:'hosting-sold-term/v2'},{...sold,expiresAtMs:1},null])
   assert.deepEqual(resolve(input({soldTerm:term,firstSuccessReceipt:success})),unavailable);
});

test('immutable exact replay retains original first-success receipt; conflict, changed current offer or subsequent promotion cannot reset it',()=>{
 const activation=resolve(input({firstSuccessReceipt:success})).activation;
 const snapshot=JSON.stringify(activation);
 const repeat=resolve(input({existingActivation:activation,firstSuccessReceipt:{...success}}));
 assert.equal(repeat.status,'recorded');assert.deepEqual(repeat.activation,activation);
 assert.deepEqual(resolve(input({existingActivation:activation})),repeat);
 for(const firstSuccessReceipt of [
  {...success,publicationGeneration:success.publicationGeneration+1,firstSuccessfulPublication:false},
  {...success,publicationGeneration:success.publicationGeneration+1},
  {...success,firstSucceededAtMs:success.firstSucceededAtMs+1000},
  {...success,receiptRef:'fictional-other-first'}, {...success,artifactSha256:'b'.repeat(64)},
  {...success,publishedRevisionId:'fictional-new-revision'},
 ])assert.deepEqual(resolve(input({existingActivation:activation,firstSuccessReceipt})),unavailable);
 for(const changed of [{...sold,offerRevision:'fictional-offer-v2'},{...sold,months:6},{...sold,purchasedAtMs:sold.purchasedAtMs+1000}])
   assert.deepEqual(resolve(input({soldTerm:changed,existingActivation:activation})),unavailable);
 assert.deepEqual(resolve(input({existingActivation:{...activation,expiresAtMs:activation.expiresAtMs+1}})),unavailable);
 assert.equal(JSON.stringify(activation),snapshot);
});

test('legacy original sold days and recorded expiry (or explicit unknown) remain exact, never converted or defaulted to twelve months',()=>{
 const legacy={contract:TERM,kind:'legacy-days',invitationId:sold.invitationId,orderId:sold.orderId,
  offerRevision:'fictional-legacy-day-offer',paidRevisionId:sold.paidRevisionId,purchasedAtMs:sold.purchasedAtMs,days:365,
  expiresAtMs:at('2027-12-01T00:00:00.000Z')};
 const snap=JSON.stringify(legacy);
 const original=resolve(input({soldTerm:legacy,firstSuccessReceipt:success}));
 assert.deepEqual(original,{status:'legacy-retained',soldTerm:legacy});assert.ok(Object.isFrozen(original.soldTerm));
 assert.notEqual(original.soldTerm,legacy);assert.equal(JSON.stringify(legacy),snap);
 const unknown={...legacy,offerRevision:null,purchasedAtMs:null,days:null,expiresAtMs:null};
 assert.deepEqual(resolve(input({soldTerm:unknown})),{status:'legacy-retained',soldTerm:unknown});
 assert.deepEqual(resolve(input({soldTerm:{...legacy,months:12}})),unavailable);
 assert.deepEqual(resolve(input({soldTerm:{...legacy,days:0}})),unavailable);
 assert.deepEqual(resolve(input({soldTerm:legacy,existingActivation:resolve(input({firstSuccessReceipt:success})).activation})),unavailable);
});

test('strict exact object metadata fails closed before accessor read',()=>{
 let read=0;const malformed=input();Object.defineProperty(malformed,'soldTerm',{get(){read++;throw Error('getter');}});
 assert.deepEqual(resolve(malformed),unavailable);
 assert.deepEqual(resolve({...input(),[Symbol('extra')]:true}),unavailable);
 assert.deepEqual(resolve(Object.create(input())),unavailable);
 const bad={...success};Object.defineProperty(bad,'firstSucceededAtMs',{get(){read++;throw Error('getter')}});
 assert.deepEqual(resolve(input({firstSuccessReceipt:bad})),unavailable);
 assert.equal(read,0);
});
