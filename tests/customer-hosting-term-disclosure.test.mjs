import test from 'node:test';
import assert from 'node:assert/strict';
import {hostingOffer} from '../workers/application/hosting-offer.mjs';
import {discloseStoredHostingTerm} from '../workers/application/hosting-term-disclosure.mjs';

// Synthetic actual stored-row shape, no payment/checkout/offer configuration.
const at=1766760000000;
const unavailable={available:false};
const legacy=(days=30,amount=12345)=>({id:'shv_'+'1'.repeat(32),invitation_id:'fictional-invitation',revision_id:'fictional-revision',
 amount_paisa:amount,currency:'INR',hosting_offer:hostingOffer({APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost',TEST_HOSTING_OFFER:JSON.stringify({version:'test-old',days})},{currency:'INR',amountPaisa:amount}).key,
 hosting_days:days,paid_at:null,expires_at:at+600000});
const known=days=>({available:true,kind:'fixed_days',durationDays:days,startBasis:'payment_confirmation'});
test('actual canonical stored fixed-day terms remain explicit before and after recorded payment; no 12-month reinterpretation',()=>{
 for(const days of [1,30,365,366,36500]){
  const row=legacy(days),before=JSON.stringify(row);
  assert.deepEqual(discloseStoredHostingTerm(row),known(days));
  const paid={...row,paid_at:at};assert.deepEqual(discloseStoredHostingTerm(paid),known(days));
  assert.equal(JSON.stringify(row),before);
 }
});
test('missing, mismatched or malformed persisted fields fail closed without inferred duration or amount',()=>{
 const row=legacy();
 for(const bad of [{hosting_days:null},{hosting_days:'30'},{hosting_days:0},{hosting_days:36501},{hosting_days:31},{hosting_offer:null},{hosting_offer:'test-old.030.INR.12345'},
  {hosting_offer:'test-old.30.INR.012345'},{hosting_offer:'test-old.30.INR.12346'},{hosting_offer:'test-old.30.USD.12345'},
  {hosting_offer:'test-old.30.INR.12345.extra'},{hosting_offer:'live-old.30.INR.12345'},
  {currency:'USD'},{amount_paisa:'12345'},{amount_paisa:12346},{amount_paisa:99},{amount_paisa:100000001},
  {paid_at:'2026-12-26'},{paid_at:-1},{id:null},{invitation_id:''},{revision_id:null}])
  assert.deepEqual(discloseStoredHostingTerm({...row,...bad}),unavailable);
 for(const key of ['hosting_offer','hosting_days','amount_paisa','currency','paid_at','id','invitation_id','revision_id']){
  const missing={...row};delete missing[key];assert.deepEqual(discloseStoredHostingTerm(missing),unavailable);
 }
 assert.deepEqual(discloseStoredHostingTerm(null),unavailable);
});
test('checkout TTL, current offered months/price, paid marker or apparent hosting date are not used',()=>{
 const row=legacy();
 Object.defineProperty(row,'expires_at',{get(){throw Error('checkout TTL read must not occur');}});
 assert.deepEqual(discloseStoredHostingTerm(row),known(30));
 assert.deepEqual(discloseStoredHostingTerm({...legacy(),expires_at:0,hostingExpiresAt:at,calendarMonths:12,currentOffer:{days:365,amountPaisa:19900},paid:true,entitled:true}),known(30));
 assert.deepEqual(discloseStoredHostingTerm({...legacy(),hosting_offer:null,hosting_days:null,hostingExpiresAt:at,calendarMonths:12}),unavailable);
 const result=discloseStoredHostingTerm(legacy());
 assert.deepEqual(Object.keys(result).sort(),['available','durationDays','kind','startBasis']);
 assert.equal(Object.isFrozen(result),true);
});
test('actual builder identity and strict row data reject accessors or inherited values',()=>{
 const row=legacy(),bad={...row};
 Object.defineProperty(bad,'hosting_days',{get(){throw Error('untrusted accessor');}});
 assert.deepEqual(discloseStoredHostingTerm(bad),unavailable);
 assert.deepEqual(discloseStoredHostingTerm(Object.create(row)),unavailable);
 assert.deepEqual(discloseStoredHostingTerm([{...row}]),unavailable);
});
