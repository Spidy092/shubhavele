import assert from 'node:assert/strict';
import {STAGING_ORIGIN} from '../../src/lib/public-site-target.mjs';
for (const endpoint of ['capabilities','get-session']) {
  const headers={Accept:'application/json'};
  if (process.env.TEST_ACCESS_COOKIE) headers.Cookie=process.env.TEST_ACCESS_COOKIE;
  const response=await fetch(STAGING_ORIGIN+'/api/auth/'+endpoint,{headers,redirect:'manual',signal:AbortSignal.timeout(10000)});
  assert.equal(response.status,200,endpoint);
  assert.match(response.headers.get('content-type')||'',/^application\/json\b/i);
  const data=await response.json();
  if (endpoint==='capabilities') assert.equal(data?.password,true);
  else assert.ok(data===null,'Expected signed-out session');
  console.log(endpoint,'passed');
}
