import test from 'node:test';
import assert from 'node:assert/strict';
import {hostingOffer} from '../workers/application/hosting-offer.mjs';

const env = {APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
  TEST_HOSTING_OFFER:JSON.stringify({version:'test-garden-v1',days:14})};
const price = {currency:'INR',amountPaisa:12345};
test('unconfigured orders stay compatible and local offers bind price and duration',()=>{
  assert.equal(hostingOffer({},price),null);
  assert.deepEqual(hostingOffer(env,price),{key:'test-garden-v1.14.INR.12345',days:14});
  assert.notEqual(hostingOffer(env,price).key,hostingOffer(env,{...price,amountPaisa:12346}).key);
});
test('refuse nonlocal or ambiguous synthetic terms',()=>{
  for(const patch of [{APP_ENV:'production'},{APP_ENV:'staging'},{AUTH_LOCAL_DEV:'false'},
      {APP_ORIGIN:'https://localhost.example.test'}, {TEST_HOSTING_OFFER:'invalid'},
      ...[0,-1,1.5,'5',36501].map(days=>({TEST_HOSTING_OFFER:JSON.stringify({version:'test-a',days})}))]){
    assert.throws(()=>hostingOffer({...env,...patch},price),{status:503});
  }
});
